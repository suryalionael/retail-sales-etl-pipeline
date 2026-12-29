# Product

<!-- impeccable:product-schema 1 -->

The owner was not available for an interview. Facts marked (assumed) are inferred from the
repository and the request, and should be confirmed or corrected.

## Platform

web

## Stack

Delegated: Vite, Preact and TypeScript, built to static files for Vercel. Small bundle, no server.

## Users

- People reviewing a data analytics student's portfolio: hiring managers and data practitioners
  who give it a few minutes, on a laptop or a phone. (assumed)
- The job: see what the shop's sales say, then judge whether the pipeline behind the numbers can be
  trusted. (assumed)

## Product Purpose

A batch ETL pipeline turns the UCI Online Retail file into a PostgreSQL star schema. The dashboard
answers sales questions from that warehouse and shows what the pipeline did to every source row.
It succeeds when a reader finds the main sales result quickly and can trace it back to the source.

## Positioning

Every source row and every pound is accounted for: loaded, or rejected with a stored reason. The
dashboard's figures come from the same run manifest that recorded those counts.

## Operating Context

The retailer is an unnamed UK online giftware shop. Many customers are wholesalers. Records run
from 1 December 2010 to 9 December 2011.

## Capabilities and Constraints

- Static site: no server, secrets or paid API.
- Filters by market, category and month apply to every sales view. The state lives in the URL.
- The last month covers nine days and must never look like a drop in sales.
- About a quarter of lines carry no customer ID, so customer views cover only identified customers.
- Categories are inferred from product names by rules. They are not in the source.
- "Returns" means cancellation invoices, which include orders entered by mistake and reversed.
- The source gives no costs, so nothing here is about profit.

## Brand Commitments

None. Copy is plain and specific, in short sentences.

## Evidence on Hand

- `web/public/data/*.json`, exported from the warehouse, including the run manifest.
- No testimonials, users or business outcomes exist. Do not imply any.

## Product Principles

- Net sales lead. Gross and returns are always visible beside them.
- State a limit where it changes how a number should be read, once.
- A number on the page can be traced to a file the pipeline wrote.

## Accessibility & Inclusion

WCAG 2.2 AA, full keyboard use, reduced motion respected, text alternatives for charts.
