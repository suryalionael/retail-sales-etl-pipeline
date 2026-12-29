import { useState } from "preact/hooks";
import type { Meta } from "../data";
import { marketName, money, percent, poundsWhole } from "../format";
import { ALL, OUTSIDE_UK, UK, net, quickReversals, returnRate, type Filters, type Money, type Slice } from "../model";
import { tipHandlers, tipText, type Tip } from "./Tooltip";

interface Props {
  dimension: "market" | "category";
  meta: Meta;
  slice: Slice;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
}

const SHOWN = 13;

export function MoneyBars({ dimension, meta, slice, filters, onChange }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [ukOff, setUkOff] = useState(false);
  const isMarket = dimension === "market";
  const labels = isMarket ? meta.countries : meta.categories;
  const rows = (isMarket ? slice.byMarket : slice.byCategory)
    .map((value, index) => ({ key: labels[index], value }))
    .filter(({ value }) => value.gross > 0 || value.returns < 0)
    .sort((a, b) => net(b.value) - net(a.value));

  const all = rows.reduce((sum, row) => sum + net(row.value), 0);
  // Hiding the market that is selected would leave nothing to show as selected.
  const ukChosen = isMarket && filters.market === UK;
  const hideUk = isMarket && ukOff && !ukChosen;
  const listed = hideUk ? rows.filter((row) => row.key !== UK) : rows;
  const widest = Math.max(1, ...listed.map((row) => Math.max(row.value.gross, -row.value.returns)));
  const visible = showAll ? listed : listed.slice(0, SHOWN);
  const selected = filters[dimension];
  const isChosen = (key: string) =>
    selected === ALL || selected === key || (selected === OUTSIDE_UK && key !== UK);

  const mistaken = quickReversals(meta).filter((item) => {
    const month = meta.months.findIndex(({ month: label }) => item.cancelled_at.startsWith(label));
    const marketOk = filters.market === ALL || filters.market === item.country;
    return marketOk && month >= filters.from && month <= filters.to;
  });

  const tip = (key: string, value: Money): Tip => ({
    title: isMarket ? marketName(key) : key,
    rows: [
      { label: "Net", value: poundsWhole(net(value)), key: "sales" },
      { label: "Returned", value: `${poundsWhole(-value.returns)} (${percent(returnRate(value))})`, key: "returns" },
      { label: "Share of net", value: all > 0 ? percent(net(value) / all) : "none" },
    ],
  });

  return (
    <section class="panel">
      <div class="panel-head">
        <h3>{isMarket ? "Net sales by market" : "Net sales by category"}</h3>
        {isMarket && (
          <label class="check">
            <input type="checkbox" checked={hideUk} disabled={ukChosen} onChange={(e) => setUkOff(e.currentTarget.checked)} />
            Hide the UK to compare the rest
          </label>
        )}
      </div>
      <p class="takeaway">{takeaway(dimension, rows, all)}</p>
      {rows.length === 0 ? (
        <p class="empty">No sales match these filters.</p>
      ) : (
        <>
          <div class="bars-head" aria-hidden="true">
            <span>{isMarket ? "Market" : "Category"}</span>
            <span />
            <span>Net</span>
            <span>Returned</span>
          </div>
          <ul class="bars">
            {visible.map(({ key, value }) => (
              <li key={key}>
                <button
                  type="button"
                  class={isChosen(key) ? "bar-row" : "bar-row faded"}
                  aria-pressed={selected === key}
                  aria-label={tipText(tip(key, value))}
                  onClick={() => onChange({ [dimension]: selected === key ? ALL : key })}
                  {...tipHandlers(() => tip(key, value))}
                >
                  <span class="name">{isMarket ? marketName(key) : key}</span>
                  <span class="track">
                    <i class="fill-sales" style={{ width: `${(Math.max(0, net(value)) / widest) * 100}%` }} />
                    <i class="fill-returns" style={{ width: `${(-value.returns / widest) * 100}%` }} />
                  </span>
                  <span class="num">{money(net(value))}</span>
                  <span class="num rate">{percent(returnRate(value))}</span>
                </button>
              </li>
            ))}
          </ul>
          {listed.length > SHOWN && (
            <button type="button" class="link" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show the top ${SHOWN}` : `Show all ${listed.length} markets`}
            </button>
          )}
        </>
      )}
      {!isMarket && (
        <p class="note">
          {mistaken.length > 0 &&
            `The high return ${mistaken.length === 1 ? "rate" : "rates"} for ${mistaken
              .map((item) => item.category)
              .join(" and ")} ${mistaken.length === 1 ? "comes" : "come"} from ${mistaken.length === 1 ? "one bulk order" : "two bulk orders"} cancelled within minutes. `}
          Categories are guessed from product names by rules. The source has none.
        </p>
      )}
    </section>
  );
}

function takeaway(
  dimension: "market" | "category",
  rows: { key: string; value: Money }[],
  all: number,
): string {
  if (rows.length === 0 || all <= 0) return "";
  const share = (count: number) =>
    percent(rows.slice(0, count).reduce((sum, row) => sum + net(row.value), 0) / all);
  if (dimension === "market") {
    const next = rows[1] && rows[1].key !== UK ? ` ${marketName(rows[1].key)} is next.` : "";
    const top = rows[0].key === UK ? "The UK" : marketName(rows[0].key);
    return `${top} makes ${share(1)} of net sales.${next}`;
  }
  return rows.length < 4
    ? `${rows[0].key} leads with ${share(1)} of net sales.`
    : `${rows[0].key} leads with ${share(1)}. The top three make ${share(3)}.`;
}
