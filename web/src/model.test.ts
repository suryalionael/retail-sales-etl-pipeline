import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Meta, Orders, Products } from "./data";
import { readFilters, writeFilters } from "./filters";
import { money, percent } from "./format";
import { ALL, OUTSIDE_UK, UK, net, sliceOrders, sliceProducts, topShare, type Money } from "./model";

const read = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), "utf8")) as T;
const meta = read<Meta>("meta");
const orders = read<Orders>("orders");
const products = read<Products>("products");

const everything = readFilters(meta, "");
const sum = (list: Money[]) => list.reduce((total, item) => total + net(item), 0);

describe("the exported data", () => {
  it("adds up to the warehouse totals the pipeline recorded", () => {
    const slice = sliceOrders(meta, orders, everything);
    expect(slice.total.gross / 100).toBeCloseTo(meta.reconciliation.gross_sales, 0);
    expect(slice.total.returns / 100).toBeCloseTo(meta.reconciliation.returns, 0);
  });

  it("reconciles warehouse plus rejects to the source file", () => {
    const { net_sales, other_charges } = meta.reconciliation;
    const { source, accepted, rejected } = meta.manifest;
    expect(net_sales + other_charges + rejected.amount).toBeCloseTo(source.amount, 2);
    expect(accepted.rows + rejected.rows).toBe(source.rows);
    expect(rejected.by_reason.reduce((n, item) => n + item.rows, 0)).toBe(rejected.rows);
  });
});

describe("cross-filtering", () => {
  const filters = readFilters(meta, "?market=Germany&category=Bags&from=2011-03&to=2011-08");
  const slice = sliceOrders(meta, orders, filters);

  it("gives orders and products the same total for the same filters", () => {
    expect(slice.total.gross).toBeGreaterThan(0);
    expect(sum(sliceProducts(meta, products, filters))).toBe(net(slice.total));
  });

  it("keeps each list consistent with the selection on its own dimension", () => {
    expect(net(slice.byMarket[meta.countries.indexOf("Germany")])).toBe(net(slice.total));
    expect(net(slice.byCategory[meta.categories.indexOf("Bags")])).toBe(net(slice.total));
    expect(sum(slice.byMonth.slice(filters.from, filters.to + 1))).toBe(net(slice.total));
  });

  it("counts an order once however many categories it spans", () => {
    const all = sliceOrders(meta, orders, everything);
    expect(all.orders).toBe(orders.sale.reduce((a, b) => a + b, 0));
    expect(all.arrivals.flat().reduce((a, b) => a + b, 0)).toBe(all.orders);
  });

  it("splits the UK from everywhere else without overlap", () => {
    const part = (market: string) => net(sliceOrders(meta, orders, { ...everything, market }).total);
    expect(part(UK) + part(OUTSIDE_UK)).toBe(part(ALL));
  });
});

describe("customer concentration", () => {
  it("measures the share held by the largest customers", () => {
    expect(topShare([60, 20, 10, 5, 5], 20)).toEqual({ count: 1, share: 0.6 });
    expect(topShare([], 10)).toEqual({ count: 0, share: 0 });
  });
});

describe("filters in the URL", () => {
  it("survive a round trip", () => {
    const filters = { market: "EIRE", category: "Bath, health and comfort", from: 2, to: 9 };
    expect(readFilters(meta, writeFilters(meta, filters))).toEqual(filters);
    expect(writeFilters(meta, everything)).toBe("");
  });

  it("fall back to everything when a value is unknown, and swap a reversed range", () => {
    expect(readFilters(meta, "?market=Atlantis&category=x&from=1999-01")).toEqual(everything);
    const reversed = readFilters(meta, "?from=2011-05&to=2011-02");
    expect([reversed.from, reversed.to]).toEqual([2, 5]);
  });
});

describe("number labels", () => {
  it("use one style per size", () => {
    expect([977_004_316, 28_300_000, -94_000, 0].map(money)).toEqual(["£9.77m", "£283k", "−£940", "£0"]);
    expect([0.847, 0.0464, 0.0004, 0].map(percent)).toEqual(["85%", "4.6%", "under 0.1%", "0.0%"]);
  });
});
