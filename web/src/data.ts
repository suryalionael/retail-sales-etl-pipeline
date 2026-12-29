/** Shapes of the files written by `python -m etl.cli export`, and the loader for them. */

export interface Check {
  stage: "source" | "split" | "warehouse";
  name: string;
  description: string;
  observed: number;
  limit: string;
  passed: boolean;
  blocking: boolean;
}

export interface Manifest {
  run_id: string;
  status: string;
  finished_at: string;
  source: { dataset: string; page: string; license: string; file: string; sha256: string; rows: number; amount: number };
  accepted: { rows: number; amount: number; first_ts: string; last_ts: string };
  rejected: {
    rows: number;
    amount: number;
    by_reason: { reason: string; description: string; rows: number; amount: number }[];
  };
  load: { mode: string; accepted_rows: number; inserted: number; already_present: number; removed: number };
  warehouse: { fact_rows: number; products: number; markets: number; days: number; rejected_rows: number };
  checks: Check[];
}

export interface Month {
  month: string;
  trading_days: number;
  first_day: string;
  last_day: string;
}

export interface CancelledOrder {
  invoice_no: string;
  stock_code: string;
  product_name: string;
  category: string;
  country: string;
  units: number;
  amount: number;
  cancelled_at: string;
  sale_invoice: string | null;
  sold_at: string | null;
}

export interface MisbookedReversal {
  stock_code: string;
  sale_invoice: string;
  reversal_invoice: string;
  amount: number;
}

export interface Meta {
  manifest: Manifest;
  reconciliation: {
    gross_sales: number;
    returns: number;
    net_sales: number;
    other_charges: number;
    charges: { item_type: string; amount: number; rows: number }[];
  };
  months: Month[];
  countries: string[];
  categories: string[];
  customers: number;
  cancelled_orders: CancelledOrder[];
  misbooked_reversals: MisbookedReversal[];
}

export interface Orders {
  month: number[];
  weekday: number[];
  hour: number[];
  country: number[];
  customer: number[];
  sale: number[];
  size: number[];
  category: number[];
  pence: number[];
}

export interface Products {
  code: string[];
  name: string[];
  category: number[];
  size: number[];
  country: number[];
  month: number[];
  gross: number[];
  returns: number[];
  units: number[];
}

async function getJson<T>(name: string): Promise<T> {
  const response = await fetch(`/data/${name}.json`).catch(() => {
    throw new Error("The site could not be reached. Check your connection, then try again.");
  });
  if (!response.ok) throw new Error(`The server returned ${response.status} for ${name}.json. Try again.`);
  return response.json() as Promise<T>;
}

export const loadCore = () => Promise.all([getJson<Meta>("meta"), getJson<Orders>("orders")]);
export const loadProducts = () => getJson<Products>("products");
