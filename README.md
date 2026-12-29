# Online Retail ETL pipeline and dashboard

A batch pipeline that loads a year of real shop transactions into PostgreSQL, and an interactive
dashboard built from the result. Every source row ends up in one of two places: the warehouse, or a
table of rejected rows with the reason stored beside it.

**[Open the dashboard](https://retail-etl-lionael.vercel.app)**

![The dashboard: net sales, a month chart and filters for market, category and month](docs/images/dashboard.png)

## What the data says

The shop is an unnamed UK online giftware retailer. The records run from 1 December 2010 to
9 December 2011.

- **Net product sales were £9.77m**: £10.25m gross, less £476k returned.
- **November 2011 was the best month** at £1.43m net, 3.0 times April.
- **The UK brought in 85%** of net sales.
- **The top 10% of identified customers bought 60%** of the net sales that carry a customer ID.
- **Two cancelled orders make up 52% of everything returned.** Each was reversed within 16 minutes
  of being placed. Without them the return rate falls from 4.6% to 2.3%.

These figures come from [`web/public/data/`](web/public/data), which `make export` writes from the
warehouse. Totals are in `meta.json`. Month, market and customer figures are summed from
`orders.json`.

## What the pipeline did

| | Rows | Value |
| --- | ---: | ---: |
| In the source file | 541,909 | £9,747,747.93 |
| Loaded | 534,128 | £9,737,069.01 |
| Rejected | 7,781 | £10,678.92 |

| Why rows were rejected | Rows | Value |
| --- | ---: | ---: |
| Exact duplicate of an earlier row on the same invoice | 5,263 | £21,740.98 |
| No product description | 1,454 | £0.00 |
| Zero price | 587 | £0.00 |
| Stock written off, damaged or lost | 474 | £0.00 |
| Bad-debt entry, not a sale | 3 | -£11,062.06 |

The loaded value is £32,974.15 below net product sales. It also holds postage, fees, manual
adjustments and vouchers, which the dashboard leaves out of sales.

## How it works

```mermaid
flowchart LR
    file[UCI Excel file] --> extract --> transform
    transform -->|accepted| load
    transform -->|rejected, with a reason| load
    load --> pg[(PostgreSQL star schema)]
    pg --> export --> json[JSON files] --> web[Dashboard]
```

- **Limits stop a bad file.** The run fails if more than 3% of rows are rejected, or more than 0.1%
  miss a key field.
- **Checks run before the commit.** The load is one transaction. Every accepted row must be in the
  warehouse and the pounds must match, or nothing is saved.
- **Reruns are safe.** Each line has a key made from its content, so loading it twice adds nothing.
- **`make etl` adds every accepted row the warehouse is missing**, whatever its date. A test loads
  the real file in two parts and gets the same result as one load. It never deletes. If the source
  has changed or dropped rows, the old ones stay and the run logs a warning.
- **`make etl-full` makes the warehouse match the source file.** It also removes rows the source no
  longer has. If that is more than 1% of loaded rows, the file may be cut off, so the run fails and
  nothing changes. The limit is `max_removed_rate` in `config/pipeline.yml`.
- **Each run leaves a record.** The 16 checks, counts and source file hash go to a manifest and the
  `etl_run` table. The dashboard shows them.
- **Airflow is optional.** The DAG runs the same extract, transform and load commands as the CLI.

The tables are `fact_sales`, `dim_date`, `dim_market`, `dim_product`, `rejected_rows` and `etl_run`.
The view `sales_lines` joins them for reporting. See [`sql/ddl.sql`](sql/ddl.sql) and
[`sql/sample_queries.sql`](sql/sample_queries.sql).

## Run it

You need Python 3.12, Node 22.12 or later, and Docker for the database. Any PostgreSQL works if you
set `DATABASE_URL` in `.env`.

```bash
python3.12 -m venv .venv && source .venv/bin/activate
make install
cp .env.example .env
make db        # start PostgreSQL
make etl       # download, transform and load
make export    # write the dashboard's data
```

`make etl` adds missing rows. `make etl-full` also removes rows the source no longer has.

```bash
cd web
npm ci
npm run dev
```

To run it from Airflow, use `make up` and open http://localhost:8080. The login is printed in the
Airflow container's log.

The schema has changed since the first version of this project. If you ran that version, remove its
database volume with `docker compose down -v` first. This deletes the old warehouse.

## Test it

```bash
make lint
make test
cd web && npm run lint && npm test && npm run build
```

The warehouse tests need PostgreSQL. They use `TEST_DATABASE_URL` if it is set, or start a temporary
server if `initdb` and `pg_ctl` are installed. Otherwise they are skipped. The two-part load test
needs the real file in `data/raw/`, so it is skipped in CI.

## Limits

- Categories are guessed from product names. They are not in the source. 1.0% of net sales could not
  be placed, and some products may be in the wrong group.
- "Returned" means cancelled. The source does not say whether goods came back.
- Exact duplicates are treated as errors. Some could be real repeat lines.
- A quarter of loaded rows have no customer ID, so customer figures leave them out.
- One £38,970 order for picnic baskets (invoice 556444) was reversed under a "Manual" code, not the
  product. It is still counted in net product sales.
- December 2011 stops on the 9th. Compare it per trading day, not by total.
- The source has no costs, so nothing here is about profit.

## Data licence

[Online Retail](https://archive.ics.uci.edu/dataset/352/online+retail) by Daqing Chen, UCI Machine
Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The dashboard's files
are summaries of it, with customer IDs replaced by a rank.
