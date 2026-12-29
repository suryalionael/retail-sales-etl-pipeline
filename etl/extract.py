from __future__ import annotations

import hashlib
import zipfile
from pathlib import Path

import requests

from etl.logging_utils import get_logger

logger = get_logger(__name__)


def download_dataset(url: str, archive: Path, extract_dir: Path, pattern: str) -> Path:
    """Download and unzip the dataset if it is not there yet. Return the source file."""
    archive.parent.mkdir(parents=True, exist_ok=True)
    extract_dir.mkdir(parents=True, exist_ok=True)

    if not any(extract_dir.glob(pattern)):
        if not archive.exists():
            logger.info("Downloading %s", url)
            # Write to a side file so an interrupted download is never mistaken for the archive.
            partial = archive.with_suffix(".part")
            with requests.get(url, stream=True, timeout=120) as response:
                response.raise_for_status()
                with partial.open("wb") as handle:
                    for chunk in response.iter_content(chunk_size=1024 * 1024):
                        handle.write(chunk)
            partial.replace(archive)
        logger.info("Extracting to %s", extract_dir)
        with zipfile.ZipFile(archive) as zip_file:
            zip_file.extractall(extract_dir)

    files = sorted(extract_dir.glob(pattern))
    if not files:
        raise FileNotFoundError(f"No file matching {pattern} in {extract_dir}")
    return files[0]


def sha256(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()
