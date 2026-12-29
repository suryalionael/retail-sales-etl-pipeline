"""The dashboard files must add up to the warehouse they came from."""

from __future__ import annotations

from etl.export import build_files
from test_warehouse import FIRST, SECOND, raw, run


def test_dashboard_files_agree_with_the_warehouse(new_schema, lenient: dict) -> None:
    conn = new_schema()
    run(conn, raw(*FIRST, *SECOND), lenient)
    files = build_files(conn)
    meta, orders, products = files["meta"], files["orders"], files["products"]

    net = round(float(conn.execute("SELECT sum(net_sales) FROM sales_lines").fetchone()[0]) * 100)
    assert sum(orders["pence"]) == net
    assert sum(products["gross"]) + sum(products["returns"]) == net
    assert sum(orders["size"]) == len(orders["category"]) == len(orders["pence"])
    assert sum(products["size"]) == len(products["month"])
    assert meta["reconciliation"]["net_sales"] * 100 == net

    # Postage is not a product, so it appears only in the reconciliation.
    assert "POST" not in products["code"]
    assert meta["reconciliation"]["charges"] == [
        {"item_type": "postage", "amount": 18.0, "rows": 1}
    ]
    # Cancellation matched to the earlier sale only when the quantity is the same.
    assert meta["cancelled_orders"][0]["sale_invoice"] is None
    assert sum(orders["sale"]) == 6
    assert orders["hour"][0] == 10
