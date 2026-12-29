/** Filters live in the address bar, so any view can be shared or bookmarked. */

import type { Meta } from "./data";
import { ALL, OUTSIDE_UK, type Filters } from "./model";

export function defaults(meta: Meta): Filters {
  return { market: ALL, category: ALL, from: 0, to: meta.months.length - 1 };
}

export function readFilters(meta: Meta, search: string): Filters {
  const params = new URLSearchParams(search);
  const start = defaults(meta);
  const known = (value: string | null, options: string[]) =>
    value !== null && options.includes(value) ? value : ALL;
  const month = (key: string, fallback: number) => {
    const found = meta.months.findIndex((item) => item.month === params.get(key));
    return found < 0 ? fallback : found;
  };
  const from = month("from", start.from);
  const to = month("to", start.to);
  return {
    market: known(params.get("market"), [OUTSIDE_UK, ...meta.countries]),
    category: known(params.get("category"), meta.categories),
    from: Math.min(from, to),
    to: Math.max(from, to),
  };
}

export function writeFilters(meta: Meta, filters: Filters): string {
  const params = new URLSearchParams();
  const start = defaults(meta);
  if (filters.market !== ALL) params.set("market", filters.market);
  if (filters.category !== ALL) params.set("category", filters.category);
  if (filters.from !== start.from) params.set("from", meta.months[filters.from].month);
  if (filters.to !== start.to) params.set("to", meta.months[filters.to].month);
  return params.toString();
}

export const sameFilters = (a: Filters, b: Filters) =>
  a.market === b.market && a.category === b.category && a.from === b.from && a.to === b.to;
