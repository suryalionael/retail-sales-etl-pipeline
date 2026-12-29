import type { Meta } from "../data";
import { marketName, monthShort } from "../format";
import { ALL, OUTSIDE_UK, type Filters } from "../model";

interface Props {
  meta: Meta;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  onReset: (() => void) | null;
}

export function FilterBar({ meta, filters, onChange, onReset }: Props) {
  const markets = [...meta.countries].sort((a, b) => marketName(a).localeCompare(marketName(b)));
  const months = meta.months.map((item, index) => (
    <option key={item.month} value={index}>
      {monthShort(item.month)}
    </option>
  ));
  return (
    <form class="filters" aria-label="Filter the sales views" onSubmit={(event) => event.preventDefault()}>
      <div class="wrap filter-row">
        <label>
          <span>Market</span>
          <select value={filters.market} onChange={(e) => onChange({ market: e.currentTarget.value })}>
            <option value={ALL}>All markets</option>
            <option value={OUTSIDE_UK}>Outside the UK</option>
            {markets.map((market) => (
              <option key={market} value={market}>
                {marketName(market)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Category</span>
          <select value={filters.category} onChange={(e) => onChange({ category: e.currentTarget.value })}>
            <option value={ALL}>All categories</option>
            {meta.categories.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          <span>From</span>
          <select
            value={filters.from}
            onChange={(e) => {
              const from = Number(e.currentTarget.value);
              onChange({ from, to: Math.max(from, filters.to) });
            }}
          >
            {months}
          </select>
        </label>
        <label>
          <span>To</span>
          <select
            value={filters.to}
            onChange={(e) => {
              const to = Number(e.currentTarget.value);
              onChange({ to, from: Math.min(to, filters.from) });
            }}
          >
            {months}
          </select>
        </label>
        <button type="button" class="button" disabled={!onReset} onClick={() => onReset?.()}>
          Clear filters
        </button>
      </div>
    </form>
  );
}
