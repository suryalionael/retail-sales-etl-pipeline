"""Checks on the warehouse, run inside the load transaction before it commits."""

from __future__ import annotations

import pandas as pd
import psycopg

from etl.catalogue import UNCATEGORISED
from etl.validate import Check


def check_warehouse(
    conn: psycopg.Connection, accepted: pd.DataFrame, removed: int, full: bool, limits: dict
) -> list[Check]:
    """Compare the warehouse with every accepted row of the source, not only the new ones."""

    def scalar(sql: str, params: tuple = ()):
        return conn.execute(sql, params).fetchone()[0] or 0

    fact_rows = scalar("SELECT count(*) FROM fact_sales")
    loaded_rows = scalar("SELECT count(*) FROM fact_sales JOIN stage USING (line_id)")
    loaded_amount = scalar(
        "SELECT sum(f.sales_amount) FROM fact_sales f JOIN stage s USING (line_id)"
    )
    missing = len(accepted) - loaded_rows
    gap = abs(round(float(accepted["amount"].sum()) - float(loaded_amount), 2))
    extra = (
        fact_rows
        - loaded_rows
        + scalar(
            "SELECT count(*) FROM rejected_rows r WHERE NOT EXISTS (SELECT 1 FROM reject_stage s"
            " WHERE (s.line_id, s.occurrence) = (r.line_id, r.occurrence))"
        )
    )
    before = fact_rows + removed
    removed_rate = removed / before if before else 0.0
    unnamed = scalar("SELECT count(*) FROM dim_product WHERE category = ''")
    uncategorised = float(
        scalar(
            "SELECT sum(net_sales) FILTER (WHERE category = %s) / nullif(sum(net_sales), 0)"
            " FROM sales_lines",
            (UNCATEGORISED,),
        )
    )
    limit = limits["warn_uncategorised_rate"]
    return [
        Check("warehouse", "fact_not_empty", "Rows in fact_sales", fact_rows, "> 0", fact_rows > 0),
        Check(
            "warehouse",
            "accepted_rows_loaded",
            "Accepted source rows that are not in fact_sales",
            missing,
            "= 0",
            missing == 0,
        ),
        Check(
            "warehouse",
            "accepted_money_loaded",
            "Difference (£) between the accepted rows and the same rows in the warehouse",
            gap,
            "= 0",
            gap == 0,
        ),
        Check(
            "warehouse",
            "rows_not_in_source",
            "Warehouse rows, loaded or rejected, that the source file does not have",
            extra,
            "= 0",
            extra == 0,
            blocking=full,
        ),
        Check(
            "warehouse",
            "removed_rate",
            "Share of loaded rows this run removed because the source no longer has them",
            round(removed_rate, 5),
            f"<= {limits['max_removed_rate']:g}",
            removed_rate <= limits["max_removed_rate"],
        ),
        Check(
            "warehouse",
            "products_classified",
            "Products with no category or type decision",
            unnamed,
            "= 0",
            unnamed == 0,
        ),
        Check(
            "warehouse",
            "uncategorised_rate",
            "Share of net product sales in products the name rules could not place",
            round(uncategorised, 5),
            f"<= {limit:g}",
            uncategorised <= limit,
            blocking=False,
        ),
    ]
