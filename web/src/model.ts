/** Everything the charts show, computed from the exported tables for one set of filters. */

import type { Meta, Orders, Products } from "./data";

export const ALL = "all";
export const OUTSIDE_UK = "outside-uk";
export const UK = "United Kingdom";

export interface Filters {
  market: string; // ALL, OUTSIDE_UK or a country
  category: string; // ALL or a category
  from: number; // month index, inclusive
  to: number; // month index, inclusive
}

/** Money in pence. `returns` is negative, so net = gross + returns. */
export interface Money {
  gross: number;
  returns: number;
}

export const net = (money: Money) => money.gross + money.returns;
export const returnRate = (money: Money) => (money.gross > 0 ? -money.returns / money.gross : 0);

export interface Slice {
  total: Money;
  orders: number;
  /** Each list ignores the filter on its own dimension, so the other choices stay visible. */
  byMonth: Money[];
  byMarket: Money[];
  byCategory: Money[];
  /** Sale orders by weekday (0 = Monday) and hour. */
  arrivals: number[][];
  customers: Customers;
}

export interface Customers {
  /** Net pence of each identified customer with a positive total, largest first. */
  ranked: number[];
  identifiedNet: number;
  anonymousNet: number;
  /** Identified customers with at least one order, and with exactly one. */
  withOrder: number;
  oneOrder: number;
}

const empty = (length: number): Money[] =>
  Array.from({ length }, () => ({ gross: 0, returns: 0 }));

function add(money: Money, pence: number) {
  if (pence >= 0) money.gross += pence;
  else money.returns += pence;
}

function marketTest(meta: Meta, market: string): (country: number) => boolean {
  if (market === ALL) return () => true;
  const wanted = meta.countries.indexOf(market === OUTSIDE_UK ? UK : market);
  return market === OUTSIDE_UK ? (country) => country !== wanted : (country) => country === wanted;
}

export function sliceOrders(meta: Meta, orders: Orders, filters: Filters): Slice {
  const inMarket = marketTest(meta, filters.market);
  const wantedCategory = meta.categories.indexOf(filters.category);
  const inCategory = (category: number) =>
    filters.category === ALL || category === wantedCategory;

  const total: Money = { gross: 0, returns: 0 };
  const byMonth = empty(meta.months.length);
  const byMarket = empty(meta.countries.length);
  const byCategory = empty(meta.categories.length);
  const arrivals = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const spend = new Float64Array(meta.customers);
  const orderCount = new Uint32Array(meta.customers);
  let anonymousNet = 0;
  let orderTotal = 0;

  let part = 0;
  for (let i = 0; i < orders.month.length; i++) {
    const month = orders.month[i];
    const country = orders.country[i];
    const customer = orders.customer[i];
    const marketOk = inMarket(country);
    const timeOk = month >= filters.from && month <= filters.to;
    let matched = false;

    for (const end = part + orders.size[i]; part < end; part++) {
      const category = orders.category[part];
      const pence = orders.pence[part];
      const categoryOk = inCategory(category);
      if (marketOk && categoryOk) add(byMonth[month], pence);
      if (timeOk && categoryOk) add(byMarket[country], pence);
      if (timeOk && marketOk) add(byCategory[category], pence);
      if (!(timeOk && marketOk && categoryOk)) continue;
      matched = true;
      add(total, pence);
      if (customer < 0) anonymousNet += pence;
      else spend[customer] += pence;
    }

    if (matched && orders.sale[i]) {
      orderTotal++;
      arrivals[orders.weekday[i]][orders.hour[i]]++;
      if (customer >= 0) orderCount[customer]++;
    }
  }

  const ranked = Array.from(spend.filter((pence) => pence > 0)).sort((a, b) => b - a);
  return {
    total,
    orders: orderTotal,
    byMonth,
    byMarket,
    byCategory,
    arrivals,
    customers: {
      ranked,
      identifiedNet: spend.reduce((sum, pence) => sum + pence, 0),
      anonymousNet,
      withOrder: orderCount.reduce((count, n) => count + (n > 0 ? 1 : 0), 0),
      oneOrder: orderCount.reduce((count, n) => count + (n === 1 ? 1 : 0), 0),
    },
  };
}

export interface ProductRow extends Money {
  code: string;
  name: string;
  category: string;
  units: number;
}

export function sliceProducts(meta: Meta, products: Products, filters: Filters): ProductRow[] {
  const inMarket = marketTest(meta, filters.market);
  const wantedCategory = meta.categories.indexOf(filters.category);
  const rows: ProductRow[] = [];
  let cell = 0;
  for (let i = 0; i < products.code.length; i++) {
    const end = cell + products.size[i];
    if (filters.category !== ALL && products.category[i] !== wantedCategory) {
      cell = end;
      continue;
    }
    const row: ProductRow = {
      code: products.code[i],
      name: products.name[i],
      category: meta.categories[products.category[i]],
      gross: 0,
      returns: 0,
      units: 0,
    };
    let seen = false;
    for (; cell < end; cell++) {
      const month = products.month[cell];
      if (month < filters.from || month > filters.to || !inMarket(products.country[cell])) continue;
      seen = true;
      row.gross += products.gross[cell];
      row.returns += products.returns[cell];
      row.units += products.units[cell];
    }
    if (seen) rows.push(row);
  }
  return rows;
}

/** Share of `ranked` spend that belongs to the top `percent` of customers. */
export function topShare(ranked: number[], percent: number): { count: number; share: number } {
  const count = ranked.length === 0 ? 0 : Math.max(1, Math.round((ranked.length * percent) / 100));
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const all = sum(ranked);
  return { count, share: all > 0 ? sum(ranked.slice(0, count)) / all : 0 };
}

const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

/** Large orders cancelled within the hour: almost certainly entered by mistake. */
export const quickReversals = (meta: Meta) =>
  meta.cancelled_orders
    .filter((item) => item.sold_at !== null)
    .map((item) => ({ ...item, wait: minutes(item.sold_at!, item.cancelled_at) }))
    .filter((item) => item.wait < 60);

/** The file stops part-way through its last month, so that month is not comparable. */
export const isPartial = (meta: Meta, month: number) => month === meta.months.length - 1;

/** Best and weakest full months inside the chosen range, if there are at least two. */
export function extremes(meta: Meta, slice: Slice, filters: Filters) {
  const full = slice.byMonth
    .map((money, month) => ({ month, value: net(money) }))
    .filter(({ month }) => month >= filters.from && month <= filters.to && !isPartial(meta, month))
    .sort((a, b) => b.value - a.value);
  return full.length < 2 ? null : { best: full[0], worst: full[full.length - 1] };
}
