"""Checks on the source file and on the accept/reject split, run before anything is loaded."""

from __future__ import annotations

from dataclasses import asdict, dataclass

import pandas as pd


@dataclass
class Check:
    stage: str  # source, split or warehouse
    name: str
    description: str
    observed: float
    limit: str
    passed: bool
    blocking: bool = True

    def as_dict(self) -> dict:
        return asdict(self)


# What to do about a failed check, where the numbers alone do not say.
HINTS = {
    "accepted_rows_loaded": "reload with --full",
    "rows_not_in_source": "changed or withdrawn rows are still loaded; reload with --full",
    "removed_rate": "the source file may be cut off; if the removals are right, raise"
    " max_removed_rate in config/pipeline.yml",
}


def describe(check: Check) -> str:
    text = f"{check.name} ({check.observed}, limit {check.limit})"
    return f"{text}: {HINTS[check.name]}" if check.name in HINTS else text


class QualityError(ValueError):
    """A blocking check failed. Carries every check so the manifest can record them."""

    def __init__(self, checks: list[Check]):
        self.checks = checks
        failed = [describe(check) for check in checks if _blocks(check)]
        super().__init__("quality checks failed: " + "; ".join(failed))


def _blocks(check: Check) -> bool:
    return check.blocking and not check.passed


def raise_on_failure(checks: list[Check]) -> None:
    if any(_blocks(check) for check in checks):
        raise QualityError(checks)


def check_source(raw_df: pd.DataFrame, required_columns: list[str]) -> list[Check]:
    present = {str(column).strip() for column in raw_df.columns}
    missing = sorted(set(required_columns) - present)
    return [
        Check(
            "source",
            "required_columns",
            "Required columns missing from the file" + (f": {missing}" if missing else ""),
            len(missing),
            "= 0",
            not missing,
        ),
        Check("source", "has_rows", "Rows in the source file", len(raw_df), "> 0", len(raw_df) > 0),
    ]


def check_split(
    normalised: pd.DataFrame, accepted: pd.DataFrame, rejected: pd.DataFrame, limits: dict
) -> list[Check]:
    rows = len(normalised)
    unexplained_rows = rows - len(accepted) - len(rejected)
    unexplained_amount = abs(
        round(
            float(normalised["amount"].sum() - accepted["amount"].sum() - rejected["amount"].sum()),
            2,
        )
    )
    reject_rate = len(rejected) / rows
    key_rate = float((rejected["reject_reason"] == "missing_key_field").sum()) / rows
    no_customer = float(accepted["customer_id"].isna().mean()) if len(accepted) else 0.0
    mixed = int((accepted.groupby("invoice_no")["country"].nunique() > 1).sum())

    return [
        Check(
            "split",
            "rows_accounted_for",
            "Source rows that are neither accepted nor rejected",
            unexplained_rows,
            "= 0",
            unexplained_rows == 0,
        ),
        Check(
            "split",
            "money_accounted_for",
            "Source value (£) missing from accepted plus rejected rows",
            unexplained_amount,
            "= 0",
            unexplained_amount == 0,
        ),
        _at_most(
            "reject_rate", "Share of source rows rejected", reject_rate, limits["max_reject_rate"]
        ),
        _at_most(
            "missing_key_rate",
            "Share of rows with a missing key field",
            key_rate,
            limits["max_missing_key_rate"],
        ),
        Check(
            "split",
            "unique_lines",
            "Accepted rows that share a line_id",
            int(accepted["line_id"].duplicated().sum()),
            "= 0",
            not accepted["line_id"].duplicated().any(),
        ),
        Check(
            "split",
            "one_country_per_invoice",
            "Invoices booked to more than one country",
            mixed,
            "= 0",
            mixed == 0,
        ),
        _at_most(
            "missing_customer_rate",
            "Share of accepted rows with no customer ID (kept, but left out of customer views)",
            no_customer,
            limits["warn_missing_customer_rate"],
            blocking=False,
        ),
    ]


def _at_most(
    name: str, description: str, value: float, limit: float, blocking: bool = True
) -> Check:
    return Check(
        "split", name, description, round(value, 5), f"<= {limit:g}", value <= limit, blocking
    )
