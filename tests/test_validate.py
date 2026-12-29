from __future__ import annotations

import pytest

from conftest import raw
from etl.pipeline import transform_frame
from etl.validate import QualityError

DAY = "2011-01-04 10:00"


def good(number: int) -> tuple:
    return (str(number), "85123A", "WHITE HEART", 6, DAY, 2.55, 17850, "United Kingdom")


NO_DESCRIPTION = ("536414", "22139", None, 56, DAY, 0.0, None, "United Kingdom")


def test_null_descriptions_are_rejected_without_stopping_the_run(config: dict) -> None:
    """Regression: 1,454 null descriptions in the real file used to abort every run."""
    result = transform_frame(raw(*map(good, range(99)), NO_DESCRIPTION), config["quality"])
    assert result["accepted"]["rows"] == 99
    counts = {item["reason"]: item["rows"] for item in result["rejected"]["by_reason"]}
    assert counts["missing_description"] == 1


def test_too_many_rejects_stop_the_run(config: dict) -> None:
    with pytest.raises(QualityError, match="reject_rate"):
        transform_frame(raw(*map(good, range(9)), NO_DESCRIPTION), config["quality"])


def test_missing_invoice_numbers_have_a_tighter_limit(config: dict) -> None:
    no_invoice = (None, *good(0)[1:])
    with pytest.raises(QualityError, match="missing_key_rate"):
        transform_frame(raw(*map(good, range(99)), no_invoice), config["quality"])


def test_missing_column_stops_the_run(config: dict) -> None:
    with pytest.raises(QualityError, match="required_columns"):
        transform_frame(raw(good(1)).drop(columns=["Country"]), config["quality"])


def test_empty_file_stops_the_run(config: dict) -> None:
    with pytest.raises(QualityError, match="has_rows"):
        transform_frame(raw(good(1)).iloc[:0], config["quality"])
