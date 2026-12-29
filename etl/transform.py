"""Clean the source file and sort every row into accepted or rejected.

No row is dropped silently. A row either goes on to the warehouse or lands in the
rejects table with one reason, and the two sets always add up to the input.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
import pandas as pd

SOURCE_COLUMNS = {
    "InvoiceNo": "invoice_no",
    "StockCode": "stock_code",
    "Description": "description",
    "Quantity": "quantity",
    "InvoiceDate": "invoice_ts",
    "UnitPrice": "unit_price",
    "CustomerID": "customer_id",
    "Country": "country",
}
KEY_FIELDS = ["invoice_no", "stock_code", "quantity", "invoice_ts", "unit_price", "country"]

# In order of precedence: a row that fails several rules is counted once, under the first.
REJECT_REASONS = {
    "missing_key_field": "Invoice, stock code, quantity, date, price or country is missing or unreadable",
    "accounting_entry": "Invoice number starts with A: a bad-debt entry, not a sale",
    "missing_description": "No product description (every such row in this source is priced at zero)",
    "stock_write_off": "Negative quantity on a normal invoice: stock written off, damaged or lost",
    "zero_price": "Price is zero or below: samples, gifts and corrections",
    "sign_mismatch": "Cancellation with a positive quantity",
    "exact_duplicate": "Every field matches an earlier row on the same invoice",
}


def read_source_excel(source_path: Path | str) -> pd.DataFrame:
    return pd.read_excel(source_path, engine="openpyxl", dtype={"InvoiceNo": str, "StockCode": str})


def normalise(raw_df: pd.DataFrame) -> pd.DataFrame:
    """Rename, trim and type the source columns. Row count does not change."""
    df = raw_df.rename(columns=lambda name: str(name).strip())
    df = df[list(SOURCE_COLUMNS)].rename(columns=SOURCE_COLUMNS).reset_index(drop=True)
    df.insert(0, "source_row", np.arange(2, len(df) + 2))  # spreadsheet row, after the header

    for column in ("invoice_no", "stock_code", "description", "country"):
        values = df[column].astype("string").str.strip()
        df[column] = values.mask(values == "")
    # 110 codes appear in both cases (15056BL and 15056bl) with the same description.
    df["stock_code"] = df["stock_code"].str.upper()
    df["invoice_no"] = df["invoice_no"].str.upper()
    df["invoice_ts"] = pd.to_datetime(df["invoice_ts"], errors="coerce").astype("datetime64[us]")
    quantity = pd.to_numeric(df["quantity"], errors="coerce")
    df["quantity"] = quantity.where(quantity % 1 == 0).astype("Int64")
    df["unit_price"] = pd.to_numeric(df["unit_price"], errors="coerce").astype("float64").round(4)
    customer = pd.to_numeric(df["customer_id"], errors="coerce").round().astype("Int64")
    df["customer_id"] = customer.astype("string")

    df["amount"] = (df["quantity"].astype("Float64") * df["unit_price"]).round(4)
    df["line_id"] = _line_ids(df)
    # Copies of the same line, numbered in file order. 1 is the original.
    df["occurrence"] = df.groupby("line_id").cumcount() + 1
    return df


def _line_ids(df: pd.DataFrame) -> list[str]:
    """Hash the content of each line.

    The source has no line number, and one built from sort order would change whenever a
    file arrives in pieces. A content hash is the same in every batch, so reloads update
    the row they created instead of adding or overwriting another.
    """
    parts = [
        df["invoice_no"],
        df["stock_code"],
        df["description"],
        df["quantity"].astype("string"),
        df["invoice_ts"].dt.strftime("%Y-%m-%dT%H:%M:%S"),
        df["unit_price"].map("{:.4f}".format),
        df["customer_id"],
        df["country"],
    ]
    columns = [part.astype("string").fillna("").tolist() for part in parts]
    return [
        hashlib.md5("\x1f".join(row).encode(), usedforsecurity=False).hexdigest()
        for row in zip(*columns, strict=True)
    ]


def split_rows(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (accepted, rejected). Rejected rows carry a reject_reason."""
    cancelled = df["invoice_no"].str.startswith("C").fillna(False).astype(bool)
    quantity = df["quantity"].fillna(0).astype("int64")
    rules = {
        "missing_key_field": df[KEY_FIELDS].isna().any(axis=1),
        "accounting_entry": df["invoice_no"].str.startswith("A").fillna(False).astype(bool),
        "missing_description": df["description"].isna(),
        "stock_write_off": ~cancelled & (quantity <= 0),
        "zero_price": df["unit_price"] <= 0,
        "sign_mismatch": cancelled & (quantity >= 0),
        "exact_duplicate": df["occurrence"] > 1,
    }
    reason = np.select(
        [rules[name].to_numpy(dtype=bool) for name in REJECT_REASONS],
        list(REJECT_REASONS),
        default="",
    )
    accepted = df[reason == ""].copy()
    accepted["line_type"] = np.where(cancelled[reason == ""], "cancellation", "sale")
    rejected = df[reason != ""].assign(reject_reason=reason[reason != ""])
    return accepted.reset_index(drop=True), rejected.reset_index(drop=True)


def build_dim_date(timestamps: pd.Series) -> pd.DataFrame:
    """One row per calendar day between the first and last timestamp, trading or not."""
    days = pd.date_range(timestamps.min().normalize(), timestamps.max().normalize(), freq="D")
    return pd.DataFrame(
        {
            "date_key": days.strftime("%Y%m%d").astype(int),
            "full_date": days.date,
            "year": days.year,
            "quarter": days.quarter,
            "month": days.month,
            "month_name": days.month_name(),
            "day": days.day,
            "day_of_week": days.day_of_week + 1,
            "day_name": days.day_name(),
            "iso_week": days.isocalendar().week.to_numpy(dtype=int),
        }
    )
