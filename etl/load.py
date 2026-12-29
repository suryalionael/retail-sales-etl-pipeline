"""Load one batch into PostgreSQL.

Everything here runs inside the caller's transaction, quality checks included. If a check
fails nothing is committed, so the warehouse never holds a half-loaded batch.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import psycopg

from etl.catalogue import categorise, item_type
from etl.config import PROJECT_ROOT
from etl.transform import build_dim_date

DDL_PATH = PROJECT_ROOT / "sql" / "ddl.sql"
LOAD_LOCK = 352_2011  # any fixed number; stops two runs loading at once

STAGE_COLUMNS = {
    "line_id": "CHAR(32)",
    "invoice_no": "TEXT",
    "line_type": "TEXT",
    "invoice_ts": "TIMESTAMP",
    "country": "TEXT",
    "stock_code": "TEXT",
    "customer_id": "TEXT",
    "description": "TEXT",
    "quantity": "INTEGER",
    "unit_price": "NUMERIC(12, 4)",
}
REJECT_COLUMNS = [
    "line_id",
    "occurrence",
    "reject_reason",
    "source_row",
    "invoice_no",
    "stock_code",
    "description",
    "quantity",
    "invoice_ts",
    "unit_price",
    "customer_id",
    "country",
]


def prepare_warehouse(conn: psycopg.Connection, ddl_path: Path = DDL_PATH) -> None:
    conn.execute("SELECT pg_advisory_xact_lock(%s)", (LOAD_LOCK,))
    conn.execute(ddl_path.read_text(encoding="utf-8"))


def is_empty(conn: psycopg.Connection) -> bool:
    return not conn.execute("SELECT EXISTS (SELECT 1 FROM fact_sales)").fetchone()[0]


def load_batch(
    conn: psycopg.Connection, accepted: pd.DataFrame, rejected: pd.DataFrame, full: bool
) -> dict:
    """Add every accepted row the warehouse does not have yet, whatever its date.

    A full load also removes what the source no longer has, so the warehouse matches it exactly.
    """
    _stage(conn, accepted, rejected)
    if not accepted.empty:
        _upsert_dates(conn, build_dim_date(accepted["invoice_ts"]))
    conn.execute(
        "INSERT INTO dim_market (country) SELECT DISTINCT country FROM stage ORDER BY 1"
        " ON CONFLICT DO NOTHING"
    )
    # Name and category are provisional here; _refresh_products settles them below.
    conn.execute(
        """
        INSERT INTO dim_product (stock_code, product_name, item_type, category)
        SELECT stock_code, min(description), 'product', '' FROM stage
        GROUP BY stock_code ORDER BY stock_code
        ON CONFLICT DO NOTHING
        """
    )
    # line_id is a hash of the whole line, so a conflict means the row is already there, unchanged.
    inserted = conn.execute(
        """
        INSERT INTO fact_sales (
            line_id, invoice_no, line_type, invoice_ts, date_key, market_key, product_key,
            customer_id, description, quantity, unit_price
        )
        SELECT s.line_id, s.invoice_no, s.line_type, s.invoice_ts,
               to_char(s.invoice_ts, 'YYYYMMDD')::int, m.market_key, p.product_key,
               s.customer_id, s.description, s.quantity, s.unit_price
        FROM stage s
        JOIN dim_market m USING (country)
        JOIN dim_product p USING (stock_code)
        ON CONFLICT (line_id) DO NOTHING
        """
    ).rowcount
    removed = _remove_absent(conn) if full else 0
    conn.execute("INSERT INTO rejected_rows SELECT * FROM reject_stage ON CONFLICT DO NOTHING")
    _refresh_products(conn)
    return {
        "inserted": inserted,
        "already_present": len(accepted) - inserted,
        "removed": removed,
    }


def _stage(conn: psycopg.Connection, accepted: pd.DataFrame, rejected: pd.DataFrame) -> None:
    columns = ", ".join(f"{name} {kind}" for name, kind in STAGE_COLUMNS.items())
    conn.execute(f"CREATE TEMP TABLE stage ({columns}, PRIMARY KEY (line_id)) ON COMMIT DROP")
    conn.execute("CREATE TEMP TABLE reject_stage (LIKE rejected_rows INCLUDING ALL) ON COMMIT DROP")
    _copy(conn, "stage", accepted[list(STAGE_COLUMNS)])
    _copy(conn, "reject_stage", rejected[REJECT_COLUMNS])
    conn.execute("ANALYZE stage")


def _remove_absent(conn: psycopg.Connection) -> int:
    """Delete what the staged source does not have. Returns how many fact rows went.

    The removed_rate check runs before the commit, so a cut-off source file is rolled back.
    """
    removed = conn.execute(
        "DELETE FROM fact_sales f"
        " WHERE NOT EXISTS (SELECT 1 FROM stage s WHERE s.line_id = f.line_id)"
    ).rowcount
    for table, key in (("dim_product", "product_key"), ("dim_market", "market_key")):
        conn.execute(
            f"DELETE FROM {table} d"
            f" WHERE NOT EXISTS (SELECT 1 FROM fact_sales f WHERE f.{key} = d.{key})"
        )
    # The calendar also holds days without sales, so only its ends can be trimmed.
    conn.execute(
        "DELETE FROM dim_date WHERE full_date < (SELECT min(invoice_ts)::date FROM fact_sales)"
        " OR full_date > (SELECT max(invoice_ts)::date FROM fact_sales)"
    )
    conn.execute("DELETE FROM rejected_rows")  # the caller writes this source's rejects back
    return removed


def _refresh_products(conn: psycopg.Connection) -> None:
    """Name each product in the batch after its most common description in the warehouse.

    212 codes have more than one description. Taking the name from all loaded history, not
    from the batch, means two small loads give the same dimension as one big one.
    """
    names = conn.execute(
        """
        SELECT DISTINCT ON (product_key) product_key, stock_code, description
        FROM (
            SELECT f.product_key, p.stock_code, f.description,
                   count(*) AS uses, max(f.invoice_ts) AS last_used
            FROM fact_sales f
            JOIN dim_product p USING (product_key)
            WHERE p.stock_code IN (SELECT stock_code FROM stage)
            GROUP BY f.product_key, p.stock_code, f.description
        ) counted
        ORDER BY product_key, uses DESC, last_used DESC, description COLLATE "C"
        """
    ).fetchall()
    with conn.cursor() as cursor:
        cursor.executemany(
            "UPDATE dim_product SET product_name = %s, item_type = %s, category = %s"
            " WHERE product_key = %s",
            [
                (name, item_type(code), categorise(name, code), product_key)
                for product_key, code, name in names
            ],
        )


def _upsert_dates(conn: psycopg.Connection, dates: pd.DataFrame) -> None:
    placeholders = ", ".join(["%s"] * len(dates.columns))
    with conn.cursor() as cursor:
        cursor.executemany(
            f"INSERT INTO dim_date ({', '.join(dates.columns)}) VALUES ({placeholders})"
            " ON CONFLICT DO NOTHING",
            dates.astype(object).values.tolist(),
        )


def _copy(conn: psycopg.Connection, table: str, df: pd.DataFrame) -> None:
    rows = df.astype(object).where(df.notna(), None)
    with (
        conn.cursor() as cursor,
        cursor.copy(f"COPY {table} ({', '.join(df.columns)}) FROM STDIN") as copy,
    ):
        for row in rows.itertuples(index=False, name=None):
            copy.write_row(row)
