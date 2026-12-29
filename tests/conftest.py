from __future__ import annotations

import os
import shutil
import subprocess
import uuid
from collections.abc import Iterator
from pathlib import Path

import pandas as pd
import psycopg
import pytest

from etl.config import PROJECT_ROOT, load_config

COLUMNS = [
    "InvoiceNo",
    "StockCode",
    "Description",
    "Quantity",
    "InvoiceDate",
    "UnitPrice",
    "CustomerID",
    "Country",
]


def raw(*rows: tuple) -> pd.DataFrame:
    """Build a source-shaped frame from tuples in COLUMNS order."""
    df = pd.DataFrame(list(rows), columns=COLUMNS)
    df["InvoiceDate"] = pd.to_datetime(df["InvoiceDate"])
    return df


@pytest.fixture
def config() -> dict:
    return load_config()


@pytest.fixture
def lenient(config: dict) -> dict:
    """The real config with limits that suit a handful of made-up rows."""
    config["quality"].update(max_reject_rate=1.0, max_missing_key_rate=1.0, max_removed_rate=0.5)
    return config


@pytest.fixture(scope="session")
def postgres_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """TEST_DATABASE_URL if set, otherwise a throwaway server from local PostgreSQL binaries."""
    if url := os.getenv("TEST_DATABASE_URL"):
        yield url
        return
    if not (shutil.which("initdb") and shutil.which("pg_ctl")):
        pytest.skip("set TEST_DATABASE_URL or put initdb and pg_ctl on PATH")
    data = tmp_path_factory.mktemp("pg") / "data"
    env = {**os.environ, "LC_ALL": "C"}
    port = 55432
    subprocess.run(
        ["initdb", "-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8"],
        check=True,
        env=env,
        stdout=subprocess.DEVNULL,
    )
    options = f"-p {port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''"
    subprocess.run(
        ["pg_ctl", "-D", data, "-o", options, "-l", data.parent / "log", "-w", "start"],
        check=True,
        env=env,
        stdout=subprocess.DEVNULL,
    )
    try:
        yield f"postgresql://postgres@127.0.0.1:{port}/postgres"
    finally:
        subprocess.run(
            ["pg_ctl", "-D", data, "-m", "immediate", "stop"],
            check=True,
            env=env,
            stdout=subprocess.DEVNULL,
        )


@pytest.fixture
def new_schema(postgres_url: str) -> Iterator:
    """A function that opens a connection on a fresh, empty schema."""
    opened: list[tuple[psycopg.Connection, str]] = []

    def connect() -> psycopg.Connection:
        schema = f"test_{uuid.uuid4().hex[:12]}"
        conn = psycopg.connect(postgres_url)
        conn.execute(f"CREATE SCHEMA {schema}")
        conn.execute(f"SET search_path TO {schema}")
        conn.commit()
        opened.append((conn, schema))
        return conn

    yield connect
    for conn, schema in opened:
        conn.rollback()
        conn.execute(f"DROP SCHEMA {schema} CASCADE")
        conn.commit()
        conn.close()


@pytest.fixture(scope="session")
def source_file() -> Path:
    files = list((PROJECT_ROOT / "data/raw/online_retail").glob("*.xlsx"))
    if not files:
        pytest.skip("the UCI file is not downloaded (run: python -m etl.cli extract)")
    return files[0]
