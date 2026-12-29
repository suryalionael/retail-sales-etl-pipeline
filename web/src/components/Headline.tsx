import type { Meta } from "../data";
import { count, marketName, money, monthLong, percent } from "../format";
import { ALL, OUTSIDE_UK, extremes, isPartial, net, returnRate, type Filters, type Slice } from "../model";

interface Props {
  meta: Meta;
  slice: Slice;
  filters: Filters;
}

export function Headline({ meta, slice, filters }: Props) {
  const total = net(slice.total);
  const { manifest } = meta;
  return (
    <div class="headline" aria-live="polite">
      <h2>{subject(meta, filters)}</h2>
      <p class="figure">{money(total)}</p>
      <p class="figure-label">net product sales from {count(slice.orders)} orders</p>
      <p class="finding">{finding(meta, slice, filters)}</p>
      <dl class="facts">
        <div>
          <dt>Gross sales</dt>
          <dd>{money(slice.total.gross)}</dd>
        </div>
        <div class="came-off">
          <dt>Came back ({percent(returnRate(slice.total))})</dt>
          <dd>{money(slice.total.returns)}</dd>
        </div>
        <div>
          <dt>Net sales</dt>
          <dd>{money(total)}</dd>
        </div>
      </dl>
      <p class="trace">
        Built from {count(manifest.source.rows)} source rows. {count(manifest.rejected.rows)} were
        rejected, each for a stated reason. <a href="#pipeline">See the checks</a>
      </p>
    </div>
  );
}

export function subject(meta: Meta, filters: Filters): string {
  const category = filters.category === ALL ? "All products" : filters.category;
  const market =
    filters.market === ALL
      ? "all markets"
      : filters.market === OUTSIDE_UK
        ? "outside the UK"
        : marketName(filters.market);
  const from = monthLong(meta.months[filters.from].month);
  const to = monthLong(meta.months[filters.to].month);
  return `${category}, ${market}, ${from === to ? from : `${from} to ${to}`}`;
}

function finding(meta: Meta, slice: Slice, filters: Filters): string {
  if (slice.total.gross === 0 && slice.total.returns === 0)
    return "Nothing was sold here in these months. Widen the months or clear a filter.";
  const found = extremes(meta, slice, filters);
  if (found) {
    const { best, worst } = found;
    const name = (month: number) => monthLong(meta.months[month].month);
    const ratio = worst.value > 0 ? best.value / worst.value : 0;
    const gap =
      ratio >= 1.95
        ? `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)} times ${name(worst.month)}, the weakest full month`
        : `against ${money(worst.value)} in ${name(worst.month)}, the weakest full month`;
    return `${name(best.month)} was the strongest month: ${money(best.value)}, ${gap}.`;
  }
  if (filters.from === filters.to && isPartial(meta, filters.from))
    return `The file stops on ${dayAndMonth(meta.months[filters.from].last_day)}, so this month is incomplete.`;
  const perOrder = slice.orders > 0 ? slice.total.gross / slice.orders : 0;
  return `${count(slice.orders)} orders, worth ${money(perOrder)} each on average before returns.`;
}

export function dayAndMonth(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${monthLong(iso.slice(0, 7)).split(" ")[0]}`;
}
