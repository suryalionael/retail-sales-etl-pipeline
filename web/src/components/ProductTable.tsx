import { useMemo, useState } from "preact/hooks";
import type { Meta, Products } from "../data";
import { count, percent, poundsExact, poundsWhole, productName } from "../format";
import { net, returnRate, sliceProducts, type Filters, type ProductRow } from "../model";

interface Props {
  meta: Meta;
  products: Products | null;
  failure: string | null;
  onRetry: () => void;
  filters: Filters;
}

const COLUMNS = {
  net: { label: "Net sales", value: net },
  units: { label: "Net units", value: (row: ProductRow) => row.units },
  returned: { label: "Returned", value: (row: ProductRow) => -row.returns },
  rate: { label: "Return rate", value: returnRate },
};
type Column = keyof typeof COLUMNS;
const STEP = 10;
/** A return rate on a few pounds of sales is noise, so ranking by rate needs this much gross. */
const RATE_MINIMUM = 1000_00;

export function ProductTable({ meta, products, failure, onRetry, filters }: Props) {
  const [sort, setSort] = useState<{ column: Column; down: boolean }>({ column: "net", down: true });
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(STEP);

  const rows = useMemo(
    () => (products ? sliceProducts(meta, products, filters) : []),
    [meta, products, filters],
  );
  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const value = COLUMNS[sort.column].value;
    return rows
      .filter((row) => sort.column !== "rate" || row.gross >= RATE_MINIMUM)
      .filter((row) => words.every((word) => `${row.name} ${row.code}`.toLowerCase().includes(word)))
      .sort((a, b) => (sort.down ? value(b) - value(a) : value(a) - value(b)));
  }, [rows, search, sort]);

  const visible = found.slice(0, limit);
  const misbooked = new Map(meta.misbooked_reversals.map((item) => [item.stock_code, item]));
  const noted = visible.filter((row) => misbooked.has(row.code)).map((row) => misbooked.get(row.code)!);
  const topTen = [...rows].sort((a, b) => net(b) - net(a)).slice(0, 10);
  const sum = (list: ProductRow[]) => list.reduce((total, row) => total + net(row), 0);

  return (
    <section class="panel">
      <div class="panel-head">
        <h3>Products</h3>
        <label class="search">
          <span>Find a product</span>
          <input
            type="search"
            value={search}
            placeholder="Name or stock code"
            onInput={(event) => {
              setSearch(event.currentTarget.value);
              setLimit(STEP);
            }}
          />
        </label>
      </div>
      <p class="takeaway">
        {rows.length > 20 &&
          sum(rows) > 0 &&
          `${count(rows.length)} products sold. The top ten make ${percent(sum(topTen) / sum(rows))} of net sales.`}
      </p>
      {failure ? (
        <div class="empty" role="alert">
          <p>The product list did not load. {failure}</p>
          <button type="button" class="button" onClick={onRetry}>
            Load products again
          </button>
        </div>
      ) : !products ? (
        <p role="status" class="empty">Loading products…</p>
      ) : found.length === 0 ? (
        <p class="empty">
          No product matches. Try fewer words{sort.column === "rate" && ", sort by net sales"} or clear a filter.
        </p>
      ) : (
        <div class="scroll" tabIndex={0} role="region" aria-label="Product table">
          <table class="products">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" class="wide-only">Category</th>
                {(Object.keys(COLUMNS) as Column[]).map((column) => (
                  <th
                    key={column}
                    scope="col"
                    class={column === "units" || column === "returned" ? "num wide-only" : "num"}
                    aria-sort={sort.column !== column ? "none" : sort.down ? "descending" : "ascending"}
                  >
                    <button
                      type="button"
                      onClick={() => setSort({ column, down: sort.column === column ? !sort.down : true })}
                    >
                      {COLUMNS[column].label}
                      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" class={sort.column === column ? "arrow on" : "arrow"}>
                        <path d={sort.column === column && !sort.down ? "M1 7 5 3l4 4" : "M1 3l4 4 4-4"} />
                      </svg>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.code}>
                  <th scope="row">
                    {productName(row.name)}
                    {misbooked.has(row.code) && <sup> *</sup>} <small>{row.code}</small>
                  </th>
                  <td class="wide-only">{row.category}</td>
                  <td class="num strong">{poundsWhole(net(row))}</td>
                  <td class="num wide-only">{count(row.units)}</td>
                  <td class="num wide-only">{poundsWhole(-row.returns)}</td>
                  <td class="num">{percent(returnRate(row))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {found.length > limit && (
        <button type="button" class="link" onClick={() => setLimit(limit + STEP)}>
          Show {Math.min(STEP, found.length - limit)} more of {count(found.length)}
        </button>
      )}
      {sort.column === "rate" && (
        <p class="note">Ranked by rate: products with at least {poundsWhole(RATE_MINIMUM)} of gross sales in this view.</p>
      )}
      {noted.map((item) => (
        <p class="note" key={item.sale_invoice}>
          * Invoice {item.sale_invoice} booked {poundsExact(item.amount)} here. The shop reversed it the
          same day under the code “Manual”, not under this product, so its yearly net sales are too high
          by that amount.
        </p>
      ))}
    </section>
  );
}
