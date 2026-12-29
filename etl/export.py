"""Write the dashboard's data files from the warehouse.

Three compact JSON files, column by column so they gzip well:
  meta.json      labels, the run manifest and the money reconciliation
  orders.json    one entry per invoice, with its value by category
  products.json  value and units by month, market and product
Money is in whole pence.
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
import psycopg

from etl.config import PROJECT_ROOT, database_url
from etl.logging_utils import get_logger

logger = get_logger(__name__)

OUTPUT_DIR = PROJECT_ROOT / "web" / "public" / "data"
MONEY = ["gross_sales", "returns", "net_sales", "other_charges"]


def export_dashboard(output_dir: Path = OUTPUT_DIR) -> None:
    with psycopg.connect(database_url()) as conn:
        files = build_files(conn)
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        path = output_dir / f"{name}.json"
        path.write_text(
            json.dumps(content, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8"
        )
        logger.info("Wrote %s (%s KB)", path, path.stat().st_size // 1024)


def build_files(conn: psycopg.Connection) -> dict[str, dict]:
    lines = _query(
        conn,
        "SELECT invoice_no, line_type, invoice_ts, country, customer_id, stock_code, product_name,"
        " category, quantity, gross_sales::float8 AS gross_sales, returns::float8 AS returns"
        " FROM sales_lines WHERE item_type = 'product'",
    )
    lines["month"] = lines["invoice_ts"].dt.strftime("%Y-%m")
    months = sorted(lines["month"].unique())
    # Largest first, so the most used labels get the shortest index.
    net = lines["gross_sales"] + lines["returns"]
    countries = _by_value(net, lines["country"])
    categories = _by_value(net, lines["category"])
    products = _by_value(net, lines["stock_code"])
    customers = _by_value(net, lines["customer_id"].dropna())

    lines["country"] = _index(lines["country"], countries)
    lines["category"] = _index(lines["category"], categories)
    lines["product"] = _index(lines["stock_code"], products)
    lines["customer"] = _index(lines["customer_id"], customers).fillna(-1).astype(int)
    lines["month"] = _index(lines["month"], months)
    names = lines.drop_duplicates("product").set_index("product").sort_index()

    return {
        "meta": {
            "manifest": conn.execute(
                "SELECT manifest FROM etl_run ORDER BY finished_at DESC LIMIT 1"
            ).fetchone()[0],
            "reconciliation": _reconciliation(conn),
            "months": _month_table(lines, months),
            "countries": countries,
            "categories": categories,
            "customers": len(customers),
            "cancelled_orders": _cancelled_orders(conn),
            "misbooked_reversals": _misbooked_reversals(conn),
        },
        "orders": _orders(lines),
        "products": {
            "code": names["stock_code"].tolist(),
            "name": names["product_name"].tolist(),
            "category": names["category"].astype(int).tolist(),
            **_products(lines),
        },
    }


def _query(conn: psycopg.Connection, sql: str) -> pd.DataFrame:
    cursor = conn.execute(sql)
    return pd.DataFrame(cursor.fetchall(), columns=[column.name for column in cursor.description])


def _by_value(value: pd.Series, label: pd.Series) -> list[str]:
    totals = value.groupby(label).sum().round(2).rename_axis("label").reset_index(name="value")
    return totals.sort_values(["value", "label"], ascending=[False, True])["label"].tolist()


def _index(values: pd.Series, labels: list[str]) -> pd.Series:
    return values.map({label: position for position, label in enumerate(labels)})


def _pence(values: pd.Series) -> list[int]:
    return (values * 100).round().astype(int).tolist()


def _month_table(lines: pd.DataFrame, months: list[str]) -> list[dict]:
    days = lines[lines["line_type"] == "sale"].assign(
        day=lambda df: df["invoice_ts"].dt.date.astype(str)
    )
    table = days.groupby("month")["day"].agg(["nunique", "min", "max"])
    return [
        {
            "month": label,
            "trading_days": int(table.loc[i, "nunique"]),
            "first_day": table.loc[i, "min"],
            "last_day": table.loc[i, "max"],
        }
        for i, label in enumerate(months)
    ]


def _orders(lines: pd.DataFrame) -> dict[str, list[int]]:
    """Invoices in time order; `size` says how many category entries belong to each."""
    invoices = lines.groupby("invoice_no", sort=False).agg(
        ts=("invoice_ts", "min"),
        country=("country", "first"),
        customer=("customer", "first"),
        month=("month", "min"),
        sale=("line_type", lambda kinds: int(kinds.iloc[0] == "sale")),
    )
    invoices = invoices.reset_index().sort_values(["ts", "invoice_no"], ignore_index=True)
    invoices["position"] = invoices.index
    parts = (
        lines.groupby(["invoice_no", "category"], as_index=False)[["gross_sales", "returns"]]
        .sum()
        .merge(invoices[["invoice_no", "position"]], on="invoice_no")
        .sort_values(["position", "category"])
    )
    return {
        "month": invoices["month"].tolist(),
        "weekday": invoices["ts"].dt.day_of_week.tolist(),
        "hour": invoices["ts"].dt.hour.tolist(),
        "country": invoices["country"].tolist(),
        "customer": invoices["customer"].tolist(),
        "sale": invoices["sale"].tolist(),
        "size": parts.groupby("position").size().tolist(),
        "category": parts["category"].tolist(),
        # An invoice is either a sale or a cancellation, so one signed value is enough.
        "pence": _pence(parts["gross_sales"] + parts["returns"]),
    }


def _products(lines: pd.DataFrame) -> dict[str, list[int]]:
    cells = (
        lines.groupby(["product", "country", "month"], as_index=False)[
            ["gross_sales", "returns", "quantity"]
        ]
        .sum()
        .sort_values(["product", "country", "month"])
    )
    return {
        "size": cells.groupby("product").size().tolist(),
        "country": cells["country"].tolist(),
        "month": cells["month"].tolist(),
        "gross": _pence(cells["gross_sales"]),
        "returns": _pence(cells["returns"]),
        "units": cells["quantity"].tolist(),
    }


def _reconciliation(conn: psycopg.Connection) -> dict:
    """Every pound in the source file, sorted into where it ended up."""
    measures = ", ".join(f"round(sum({name}), 2)::float8 AS {name}" for name in MONEY)
    totals = _query(conn, f"SELECT {measures} FROM sales_lines").iloc[0].to_dict()
    charges = _query(
        conn,
        "SELECT item_type, round(sum(other_charges), 2)::float8 AS amount, count(*) AS rows"
        " FROM sales_lines WHERE item_type <> 'product' GROUP BY 1 ORDER BY 1",
    )
    return {**totals, "charges": charges.to_dict("records")}


def _cancelled_orders(conn: psycopg.Connection) -> list[dict]:
    """The largest product cancellations, each with the matching sale if there is one.

    A match is the same customer, product and quantity, sold earlier.
    """
    return _query(
        conn,
        """
        SELECT c.invoice_no, c.stock_code, c.product_name, c.category, c.country,
               -c.quantity AS units, -c.returns::float8 AS amount,
               to_char(c.invoice_ts, 'YYYY-MM-DD"T"HH24:MI') AS cancelled_at,
               s.invoice_no AS sale_invoice,
               to_char(s.invoice_ts, 'YYYY-MM-DD"T"HH24:MI') AS sold_at
        FROM sales_lines c
        LEFT JOIN LATERAL (
            SELECT invoice_no, invoice_ts FROM sales_lines s
            WHERE s.line_type = 'sale' AND s.customer_id = c.customer_id
              AND s.stock_code = c.stock_code AND s.quantity = -c.quantity
              AND s.invoice_ts <= c.invoice_ts
            ORDER BY s.invoice_ts DESC LIMIT 1
        ) s ON true
        WHERE c.returns < 0
        ORDER BY c.returns, c.invoice_no
        LIMIT 5
        """,
    ).to_dict("records")


def _misbooked_reversals(conn: psycopg.Connection) -> list[dict]:
    """Product sales over £1,000 reversed the same day under a non-product code.

    Net product sales still include these, because the reversal sits in other charges.
    """
    return _query(
        conn,
        """
        SELECT s.stock_code, s.invoice_no AS sale_invoice, r.invoice_no AS reversal_invoice,
               s.gross_sales::float8 AS amount
        FROM sales_lines r
        JOIN sales_lines s
          ON s.customer_id = r.customer_id AND s.full_date = r.full_date
         AND s.gross_sales = -r.other_charges AND s.invoice_ts <= r.invoice_ts
        WHERE r.line_type = 'cancellation' AND r.other_charges <= -1000
        ORDER BY s.gross_sales DESC, s.invoice_no
        """,
    ).to_dict("records")
