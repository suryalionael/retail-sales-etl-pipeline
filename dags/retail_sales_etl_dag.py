"""Run the retail pipeline daily.

Each task calls the project's CLI in the project's own virtualenv, so Airflow's pinned
packages and the pipeline's never have to agree. Files in data/processed carry the output
of one step to the next.
"""

from __future__ import annotations

import os
from datetime import timedelta

import pendulum
from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk import DAG

PROJECT_DIR = os.environ.get("RETAIL_ETL_HOME", "/opt/retail-etl")
PYTHON = os.environ.get("RETAIL_ETL_PYTHON", f"{PROJECT_DIR}/.venv/bin/python")

with DAG(
    dag_id="retail_sales_etl",
    description="Extract, clean, load and check the UCI Online Retail dataset.",
    schedule="@daily",
    start_date=pendulum.datetime(2024, 1, 1, tz="UTC"),
    catchup=False,
    max_active_runs=1,  # the steps share data/processed
    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},
    tags=["retail"],
) as dag:

    def step(command: str) -> BashOperator:
        return BashOperator(
            task_id=command,
            bash_command=f'"{PYTHON}" -m etl.cli {command}',
            cwd=PROJECT_DIR,
            append_env=True,
        )

    step("extract") >> step("transform") >> step("load")
