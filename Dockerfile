# Airflow with the pipeline installed beside it in its own virtualenv.
FROM apache/airflow:3.4.1-python3.12

USER root
RUN install -d -o airflow -g root /opt/retail-etl
USER airflow

WORKDIR /opt/retail-etl
COPY requirements.txt .
RUN python -m venv .venv && .venv/bin/pip install --no-cache-dir -r requirements.txt

COPY --chown=airflow:root config config
COPY --chown=airflow:root etl etl
COPY --chown=airflow:root sql sql
COPY --chown=airflow:root dags /opt/airflow/dags
RUN mkdir -p data/raw data/processed

WORKDIR /opt/airflow
CMD ["standalone"]
