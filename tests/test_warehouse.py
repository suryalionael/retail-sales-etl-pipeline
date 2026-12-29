"""Load into a real PostgreSQL server."""

from __future__ import annotations

import pandas as pd
import psycopg
import pytest

from conftest import raw
from etl.pipeline import load_frames, transform_frame
from etl.transform import read_source_excel
from etl.validate import QualityError

UK = "United Kingdom"
FIRST = [
    ("536365", "85123A", "WHITE HANGING HEART T-LIGHT HOLDER", 6, "2011-01-04 10:00", 2.55, 1, UK),
    ("536365", "POST", "POSTAGE", 1, "2011-01-04 10:00", 18.0, 1, UK),
    ("536366", "22423", "CAKESTAND", 2, "2011-01-05 11:00", 12.75, 2, "France"),
    # This invoice and the next batch's first line share the newest timestamp.
    ("536367", "22423", "CAKESTAND", 1, "2011-01-05 11:01", 12.75, 3, UK),
]
SECOND = [
    ("536368", "22423", "REGENCY CAKESTAND 3 TIER", 1, "2011-01-05 11:01", 12.75, 4, UK),
    # Continues invoice 536367 a minute later.
    ("536367", "85123A", "WHITE HANGING HEART T-LIGHT HOLDER", 3, "2011-01-05 11:02", 2.55, 3, UK),
    ("536369", "22423", "REGENCY CAKESTAND 3 TIER", 1, "2011-01-06 09:00", 12.75, 4, UK),
    ("536370", "22423", "REGENCY CAKESTAND 3 TIER", 5, "2011-01-10 09:00", 12.75, 4, UK),
    ("C536371", "22423", "REGENCY CAKESTAND 3 TIER", -2, "2011-01-10 10:00", 12.75, 4, UK),
    ("536370", "22423", "REGENCY CAKESTAND 3 TIER", 5, "2011-01-10 09:00", 12.75, 4, UK),
    ("536372", "22139", None, 9, "2011-01-10 11:00", 0.0, None, UK),
]


def run(conn: psycopg.Connection, source: pd.DataFrame, config: dict, full: bool = False) -> dict:
    result = transform_frame(source, config["quality"])
    accepted, rejected = result.pop("accepted_df"), result.pop("rejected_df")
    manifest = load_frames(conn, result, accepted, rejected, config, full=full)
    conn.commit()
    return manifest


def contents(conn: psycopg.Connection) -> dict[str, list[tuple]]:
    """Everything in the warehouse by business key, ignoring surrogate keys and load times."""
    return {
        "lines": conn.execute(
            "SELECT line_id, invoice_no, line_type, invoice_ts, country, customer_id, stock_code,"
            " product_name, item_type, category, quantity, unit_price, gross_sales, returns,"
            " net_sales, other_charges FROM sales_lines ORDER BY line_id"
        ).fetchall(),
        "dates": conn.execute("SELECT * FROM dim_date ORDER BY date_key").fetchall(),
        "rejects": conn.execute(
            "SELECT line_id, occurrence, reject_reason FROM rejected_rows ORDER BY 1, 2"
        ).fetchall(),
    }


def test_measures_are_kept_apart(new_schema, lenient: dict) -> None:
    conn = new_schema()
    run(conn, raw(*FIRST, *SECOND), lenient)
    gross, returns, net, other = conn.execute(
        "SELECT sum(gross_sales), sum(returns), sum(net_sales), sum(other_charges) FROM sales_lines"
    ).fetchone()
    assert float(gross) == pytest.approx(150.45)
    assert float(returns) == pytest.approx(-25.50)
    assert net == gross + returns
    assert float(other) == 18.0


def test_rerun_changes_nothing(new_schema, lenient: dict) -> None:
    conn = new_schema()
    source = raw(*FIRST, *SECOND)
    run(conn, source, lenient)
    before = contents(conn)
    for full in (False, True):
        manifest = run(conn, source, lenient, full=full)
        assert manifest["load"]["inserted"] == 0
        assert contents(conn) == before


@pytest.mark.parametrize("second_file_repeats_the_first", [True, False])
def test_two_batches_equal_one_full_load(
    new_schema, lenient: dict, second_file_repeats_the_first: bool
) -> None:
    """Regression: rows sharing the last loaded timestamp were skipped, and line numbers and
    product names depended on how the file was cut."""
    full, split = new_schema(), new_schema()
    run(full, raw(*FIRST, *SECOND), lenient)

    run(split, raw(*FIRST), lenient)
    second = [*FIRST, *SECOND] if second_file_repeats_the_first else SECOND
    manifest = run(split, raw(*second), lenient)

    assert manifest["load"]["mode"] == "incremental"
    assert contents(split) == contents(full)


def test_failed_check_leaves_the_warehouse_unchanged(
    new_schema, lenient: dict, monkeypatch: pytest.MonkeyPatch
) -> None:
    conn = new_schema()
    run(conn, raw(*FIRST), lenient)
    before = contents(conn)

    result = transform_frame(raw(*FIRST, *SECOND), lenient["quality"])
    accepted, rejected = result.pop("accepted_df"), result.pop("rejected_df")
    accepted["amount"] += 1  # the batch no longer agrees with what is loaded
    with pytest.raises(QualityError, match="batch_money_loaded"):
        load_frames(conn, result, accepted, rejected, lenient)
    conn.rollback()
    assert contents(conn) == before


def test_real_file_loaded_in_two_parts_equals_one_load(new_schema, config, source_file) -> None:
    """The whole UCI file, cut at its midpoint. Skipped when the file is not downloaded."""
    source = read_source_excel(source_file)
    # The first half alone can breach the reject limit, which is about the whole file.
    config["quality"]["max_reject_rate"] = 0.05
    full, split = new_schema(), new_schema()
    run(full, source, config)
    run(split, source.iloc[: len(source) // 2], config)
    run(split, source, config)
    assert contents(split) == contents(full)
