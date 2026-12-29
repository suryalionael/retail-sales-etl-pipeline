.PHONY: install lint format test etl etl-full export db up down

PYTHON ?= python3

install:
	$(PYTHON) -m pip install -r requirements-dev.txt

lint:
	$(PYTHON) -m ruff check .
	$(PYTHON) -m ruff format --check .

format:
	$(PYTHON) -m ruff check --fix .
	$(PYTHON) -m ruff format .

test:
	$(PYTHON) -m pytest

etl:
	$(PYTHON) -m etl.cli run

etl-full:
	$(PYTHON) -m etl.cli run --full

export:
	$(PYTHON) -m etl.cli export

db:
	docker compose up -d postgres

up:
	docker compose up --build

down:
	docker compose down
