from __future__ import annotations

import pandas as pd

from conftest import raw
from etl.transform import REJECT_REASONS, build_dim_date, normalise, split_rows

DAY = "2011-01-04 10:00"
GOOD = ("536365", "85123A", "WHITE HEART", 6, DAY, 2.55, 17850, "United Kingdom")


def reasons(*rows: tuple) -> list[str]:
    _, rejected = split_rows(normalise(raw(*rows)))
    return rejected["reject_reason"].tolist()


def test_every_row_is_accepted_or_rejected_with_a_reason() -> None:
    rows = [
        GOOD,
        ("C536379", "85123A", "WHITE HEART", -1, DAY, 2.55, 17850, "United Kingdom"),
        ("536414", "22139", None, 56, DAY, 0.0, None, "United Kingdom"),
        ("A563185", "B", "Adjust bad debt", 1, DAY, 11062.06, None, "United Kingdom"),
        ("537032", "21275", "?", -30, DAY, 0.0, None, "United Kingdom"),
        ("539263", "22560", "CLAY", 4, DAY, 0.0, 12415, "Germany"),
        ("C536380", "22560", "CLAY", 4, DAY, 1.0, 12415, "Germany"),
        (None, "22560", "CLAY", 4, DAY, 1.0, 12415, "Germany"),
        GOOD,
    ]
    accepted, rejected = split_rows(normalise(raw(*rows)))

    assert accepted["line_type"].tolist() == ["sale", "cancellation"]
    assert rejected["reject_reason"].tolist() == [
        "missing_description",
        "accounting_entry",
        "stock_write_off",
        "zero_price",
        "sign_mismatch",
        "missing_key_field",
        "exact_duplicate",
    ]
    assert set(rejected["reject_reason"]) == set(REJECT_REASONS)
    assert len(accepted) + len(rejected) == len(rows)


def test_cancellations_keep_their_negative_value() -> None:
    line = ("C536379", "85123A", "WHITE HEART", -2, DAY, 2.55, 17850, "United Kingdom")
    accepted, _ = split_rows(normalise(raw(line)))
    assert accepted["amount"].tolist() == [-5.1]


def test_a_row_failing_several_rules_is_counted_once() -> None:
    assert reasons(("536414", "22139", None, -5, DAY, 0.0, None, "United Kingdom")) == [
        "missing_description"
    ]


def test_same_product_twice_on_an_invoice_is_kept_when_anything_differs() -> None:
    other = (*GOOD[:3], 12, *GOOD[4:])
    assert reasons(GOOD, other) == []


def test_stock_code_case_does_not_split_a_product() -> None:
    lower = ("536370", "85123a", *GOOD[2:])
    assert normalise(raw(GOOD, lower))["stock_code"].nunique() == 1


def test_line_id_does_not_depend_on_row_order_or_batch() -> None:
    a, b = GOOD, ("536366", *GOOD[1:])
    together = normalise(raw(b, a)).set_index("invoice_no")["line_id"]
    alone = normalise(raw(a)).set_index("invoice_no")["line_id"]
    assert together["536365"] == alone["536365"]
    assert together.is_unique


def test_unreadable_values_are_rejected_not_crashed_on() -> None:
    bad_quantity = (*GOOD[:3], "six", *GOOD[4:])
    fractional = (*GOOD[:3], 1.5, *GOOD[4:])
    assert reasons(bad_quantity) == ["missing_key_field"]
    assert reasons(fractional) == ["missing_key_field"]


def test_date_dimension_includes_days_without_sales() -> None:
    dates = build_dim_date(pd.Series(pd.to_datetime(["2011-01-07 15:00", "2011-01-10 09:00"])))
    assert dates["day_name"].tolist() == ["Friday", "Saturday", "Sunday", "Monday"]
    assert dates["date_key"].iloc[0] == 20110107
