from __future__ import annotations

import argparse

from etl import pipeline
from etl.export import export_dashboard


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="etl", description="Online retail ETL pipeline")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("extract", help="download and unzip the source file")
    commands.add_parser("transform", help="clean the source and split accepted from rejected rows")
    for name, text in (
        ("load", "load the last transform into PostgreSQL and check it"),
        ("run", "extract, transform and load"),
    ):
        command = commands.add_parser(name, help=text)
        command.add_argument(
            "--full",
            action="store_true",
            help="also remove rows the source no longer has, so the warehouse matches it exactly",
        )
    commands.add_parser("export", help="write the dashboard data files from the warehouse")
    args = parser.parse_args(argv)

    if args.command == "export":
        export_dashboard()
        return
    try:
        if args.command == "extract":
            pipeline.extract()
        if args.command in ("transform", "run"):
            pipeline.transform()
        if args.command in ("load", "run"):
            pipeline.load(full=args.full)
    except Exception as error:
        pipeline.record_failure(error)
        raise


if __name__ == "__main__":
    main()
