from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import yaml
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "config" / "pipeline.yml"
DEFAULT_DATABASE_URL = "postgresql://retail:retail@localhost:5432/retail_warehouse"


def load_config(config_path: Path | str = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    with Path(config_path).open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def database_url() -> str:
    load_dotenv(PROJECT_ROOT / ".env")
    return os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL)


def project_path(relative: str) -> Path:
    return PROJECT_ROOT / relative
