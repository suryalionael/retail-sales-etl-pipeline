"""The three pipeline steps. The CLI and the Airflow DAG both call these."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
import psycopg

from etl.config import database_url, load_config, project_path
from etl.extract import download_dataset, sha256
from etl.load import load_batch, prepare_warehouse, read_watermark
from etl.logging_utils import get_logger
from etl.quality import check_warehouse
from etl.transform import REJECT_REASONS, normalise, read_source_excel, split_rows
from etl.validate import Check, QualityError, check_source, check_split, raise_on_failure

logger = get_logger(__name__)


def _processed(name: str) -> Path:
    folder = project_path(load_config()["paths"]["processed_dir"])
    folder.mkdir(parents=True, exist_ok=True)
    return folder / name


def _write_json(name: str, content: dict) -> Path:
    path = _processed(name)
    path.write_text(json.dumps(content, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def extract() -> Path:
    dataset = load_config()["dataset"]
    return download_dataset(
        dataset["url"],
        project_path(dataset["archive_path"]),
        project_path(dataset["extract_dir"]),
        dataset["source_file_pattern"],
    )


def transform(source_file: Path | None = None) -> dict:
    """Split the source into accepted and rejected rows on disk and return the summary."""
    config = load_config()
    source_file = source_file or extract()
    started = datetime.now(UTC)
    raw_df = read_source_excel(source_file)
    summary = transform_frame(raw_df, config["quality"])
    summary["source"] = {
        "dataset": config["dataset"]["name"],
        "page": config["dataset"]["source_page"],
        "license": config["dataset"]["license"],
        "file": source_file.name,
        "sha256": sha256(source_file),
        "rows": len(raw_df),
        "amount": summary.pop("source_amount"),
    }
    summary["started_at"] = started.isoformat(timespec="seconds")
    accepted, rejected = summary.pop("accepted_df"), summary.pop("rejected_df")
    accepted.to_parquet(_processed("accepted.parquet"), index=False)
    rejected.to_parquet(_processed("rejected.parquet"), index=False)
    _write_json("transform_summary.json", summary)
    logger.info("Accepted %s rows, rejected %s", f"{len(accepted):,}", f"{len(rejected):,}")
    return summary


def transform_frame(raw_df: pd.DataFrame, limits: dict) -> dict:
    """Pure part of transform: DataFrame in, split and checks out."""
    checks = check_source(raw_df, limits["required_columns"])
    raise_on_failure(checks)
    normalised = normalise(raw_df)
    accepted, rejected = split_rows(normalised)
    checks += check_split(normalised, accepted, rejected, limits)
    raise_on_failure(checks)

    by_reason = rejected.groupby("reject_reason")["amount"].agg(["size", "sum"])
    return {
        "accepted_df": accepted,
        "rejected_df": rejected,
        "source_amount": round(float(normalised["amount"].sum()), 2),
        "accepted": {
            "rows": len(accepted),
            "amount": round(float(accepted["amount"].sum()), 2),
            "first_ts": accepted["invoice_ts"].min().isoformat(),
            "last_ts": accepted["invoice_ts"].max().isoformat(),
        },
        "rejected": {
            "rows": len(rejected),
            "amount": round(float(rejected["amount"].sum()), 2),
            "by_reason": [
                {
                    "reason": reason,
                    "description": text,
                    "rows": int(by_reason["size"].get(reason, 0)),
                    "amount": round(float(by_reason["sum"].get(reason, 0.0)), 2),
                }
                for reason, text in REJECT_REASONS.items()
            ],
        },
        "checks": [check.as_dict() for check in checks],
    }


def load(full: bool = False) -> dict:
    """Load what the last transform produced, check it, commit, and write the run manifest."""
    config = load_config()
    summary = json.loads(_processed("transform_summary.json").read_text(encoding="utf-8"))
    accepted = pd.read_parquet(_processed("accepted.parquet"))
    rejected = pd.read_parquet(_processed("rejected.parquet"))
    with psycopg.connect(database_url()) as conn:
        manifest = load_frames(conn, summary, accepted, rejected, config, full=full)
    path = _write_json("run_manifest.json", manifest)
    _processed("run_manifest.failed.json").unlink(missing_ok=True)
    logger.info(
        "Committed %s new rows, %s in the warehouse. Manifest: %s",
        f"{manifest['load']['inserted']:,}",
        f"{manifest['warehouse']['fact_rows']:,}",
        path,
    )
    return manifest


def load_frames(
    conn: psycopg.Connection,
    summary: dict,
    accepted: pd.DataFrame,
    rejected: pd.DataFrame,
    config: dict,
    full: bool = False,
) -> dict:
    """Load inside the caller's transaction. Raises QualityError before commit on a failed check."""
    prepare_warehouse(conn)
    since = None if full else read_watermark(conn, config["incremental"]["lookback_days"])
    batch = accepted if since is None else accepted[accepted["invoice_ts"] >= since]
    counts = load_batch(conn, batch, rejected)
    checks = check_warehouse(conn, batch, config["quality"])
    raise_on_failure(checks)

    manifest = {
        "run_id": str(uuid.uuid4()),
        "status": "success",
        **summary,
        "finished_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "load": {
            "mode": "full" if since is None else "incremental",
            "since": None if since is None else since.isoformat(),
            "before_window": len(accepted) - len(batch),
            "batch_rows": len(batch),
            **counts,
        },
        "warehouse": _table_counts(conn),
        "checks": summary.get("checks", []) + [check.as_dict() for check in checks],
    }
    conn.execute(
        "INSERT INTO etl_run (run_id, manifest) VALUES (%s, %s)",
        (manifest["run_id"], json.dumps(manifest)),
    )
    return manifest


def _table_counts(conn: psycopg.Connection) -> dict[str, int]:
    tables = {
        "fact_rows": "fact_sales",
        "products": "dim_product",
        "markets": "dim_market",
        "days": "dim_date",
        "rejected_rows": "rejected_rows",
    }
    return {
        name: conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        for name, table in tables.items()
    }


def record_failure(error: Exception) -> None:
    """Leave a manifest behind for a failed run, listing the checks that stopped it."""
    checks: list[Check] = error.checks if isinstance(error, QualityError) else []
    _write_json(
        "run_manifest.failed.json",
        {
            "status": "failed",
            "finished_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "error": str(error),
            "checks": [check.as_dict() for check in checks],
        },
    )
