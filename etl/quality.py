"""Checks on the warehouse, run inside the load transaction before it commits."""

from __future__ import annotations

import pandas as pd
import psycopg

from etl.catalogue import UNCATEGORISED
from etl.validate import Check


def check_warehouse(conn: psycopg.Connection, batch: pd.DataFrame, limits: dict) -> list[Check]:
    def scalar(sql: str, params: tuple = ()):
        return conn.execute(sql, params).fetchone()[0] or 0

    fact_rows = scalar("SELECT count(*) FROM fact_sales")
    missing = scalar(
        "SELECT count(*) FROM stage s"
        " WHERE NOT EXISTS (SELECT 1 FROM fact_sales f WHERE f.line_id = s.line_id)"
    )
    loaded_amount = scalar(
        "SELECT sum(f.sales_amount) FROM fact_sales f JOIN stage s USING (line_id)"
    )
    gap = abs(round(float(batch["amount"].sum()) - float(loaded_amount), 2))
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
            "batch_rows_loaded",
            "Batch rows that did not reach fact_sales",
            missing,
            "= 0",
            missing == 0,
        ),
        Check(
            "warehouse",
            "batch_money_loaded",
            "Difference (£) between the batch and the same rows summed in the warehouse",
            gap,
            "= 0",
            gap == 0,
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
