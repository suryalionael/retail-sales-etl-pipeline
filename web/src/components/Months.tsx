import { useRef, useState } from "preact/hooks";
import type { Meta } from "../data";
import { count, money, monthInitials, monthLong, percent, poundsWhole } from "../format";
import { isPartial, net, returnRate, type Filters, type Money, type Slice } from "../model";
import { dayAndMonth } from "./Headline";
import { hideTip, tipHandlers, tipText, type Tip } from "./Tooltip";
import { ticks, useWidth } from "./useWidth";

interface Props {
  meta: Meta;
  slice: Slice;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
}

const HEIGHT = 330;
const TOP = 26;
const BOTTOM = 40;
const LEFT = 52;

export function Months({ meta, slice, filters, onChange }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [perDay, setPerDay] = useState(false);
  const drag = useRef<number | null>(null);

  const scale = (month: number) => (perDay ? 1 / meta.months[month].trading_days : 1);
  const values: Money[] = slice.byMonth.map(({ gross, returns }, month) => ({
    gross: gross * scale(month),
    returns: returns * scale(month),
  }));
  const highest = Math.max(0, ...values.map((value) => value.gross));
  const lowest = Math.min(0, ...values.map(net));
  // A month a few pounds below zero should not cost a quarter of the plot.
  const empty = highest === 0 && lowest === 0;
  const axis = ticks(-lowest > highest * 0.05 ? lowest : 0, highest);
  const low = axis[0];
  const high = axis[axis.length - 1];
  const y = (value: number) => TOP + ((high - Math.max(low, value)) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const slot = Math.max(0, width - LEFT) / values.length;
  const bar = Math.min(44, slot * 0.68);

  const best = values.reduce((top, value, month) => (net(value) > net(values[top]) ? month : top), 0);
  const last = meta.months.length - 1;
  const lastDay = dayAndMonth(meta.months[last].last_day);

  const tip = (month: number): Tip => {
    const value = values[month];
    const unit = perDay ? " a trading day" : "";
    return {
      title: monthLong(meta.months[month].month),
      rows: [
        { label: "Net", value: poundsWhole(net(value)) + unit, key: "sales" },
        { label: "Returned", value: `${poundsWhole(-value.returns)} (${percent(returnRate(value))})`, key: "returns" },
        { label: "Gross", value: poundsWhole(value.gross) + unit },
        { label: "Trading days", value: count(meta.months[month].trading_days) },
      ],
      note: isPartial(meta, month) ? `Data stops on ${lastDay}` : undefined,
    };
  };

  const pick = (month: number, extend: boolean) => {
    if (extend) onChange({ from: Math.min(filters.from, month), to: Math.max(filters.to, month) });
    else if (filters.from === month && filters.to === month) onChange({ from: 0, to: last });
    else onChange({ from: month, to: month });
  };
  const monthAt = (event: PointerEvent) => {
    const left = ref.current!.getBoundingClientRect().left + LEFT;
    return Math.min(last, Math.max(0, Math.floor((event.clientX - left) / slot)));
  };

  return (
    <figure class="panel months">
      <div class="panel-head">
        <h3>Product sales by month</h3>
        <fieldset class="toggle">
          <legend class="sr">Show each month as</legend>
          {[false, true].map((option) => (
            <label key={String(option)}>
              <input type="radio" name="measure" checked={perDay === option} onChange={() => setPerDay(option)} />
              <span>{option ? "Per trading day" : "Month total"}</span>
            </label>
          ))}
        </fieldset>
      </div>
      {!empty && (
        <p class="legend">
          <span><i class="swatch sales" /> Net</span>
          <span><i class="swatch returns" /> Returned</span>
          <span class="hint">Click a month to filter. Drag for a range.</span>
        </p>
      )}
      <div ref={ref} class="plot">
        {empty ? (
          <p class="empty">No sales match these filters.</p>
        ) : width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="group"
            aria-label={`Product sales by month${perDay ? ", per trading day" : ""}. Each month is a button that filters the page.`}
            onPointerDown={(event) => (drag.current = monthAt(event))}
            onPointerUp={(event) => {
              const start = drag.current;
              drag.current = null;
              if (start === null) return;
              const end = monthAt(event);
              hideTip();
              if (start === end) pick(end, event.shiftKey);
              else onChange({ from: Math.min(start, end), to: Math.max(start, end) });
            }}
            onPointerLeave={() => (drag.current = null)}
          >
            <defs>
              <pattern id="partial" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" class="hatch-ground" />
                <rect width="3" height="6" class="hatch-line" />
              </pattern>
            </defs>
            {axis.map((value) => (
              <g key={value}>
                <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} class={value === 0 ? "base" : "grid"} />
                <text x={LEFT - 8} y={y(value) + 4} class="tick" text-anchor="end">
                  {money(value)}
                </text>
              </g>
            ))}
            {values.map((value, month) => {
              const x = LEFT + slot * month + (slot - bar) / 2;
              const netValue = net(value);
              const chosen = month >= filters.from && month <= filters.to;
              const partial = isPartial(meta, month);
              // The returned part is torn off the top of the column by a small gap.
              // The gap lifts the piece and takes nothing from its height, which stays to scale.
              const gap = value.returns < 0 && netValue > 0 ? 3 : 0;
              const returnedHeight = value.returns < 0 ? Math.max(1, y(netValue) - y(value.gross)) : 0;
              return (
                <g
                  key={month}
                  class={chosen ? "column" : "column faded"}
                  role="button"
                  tabIndex={0}
                  aria-pressed={chosen && filters.from === filters.to}
                  aria-label={tipText(tip(month))}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    pick(month, event.shiftKey);
                  }}
                  {...tipHandlers(() => tip(month))}
                >
                  <rect x={LEFT + slot * month} y={0} width={slot} height={HEIGHT} class="hit" />
                  {netValue > 0 && (
                    <rect
                      x={x}
                      y={y(netValue)}
                      width={bar}
                      height={y(0) - y(netValue)}
                      class="fill-sales"
                      fill={partial ? "url(#partial)" : undefined}
                      style={partial ? { fill: "url(#partial)" } : undefined}
                    />
                  )}
                  <rect
                    x={x}
                    y={y(netValue) - gap - returnedHeight}
                    width={bar}
                    height={returnedHeight}
                    class="fill-returns"
                  />
                  {month === best && (
                    <text x={x + bar / 2} y={y(value.gross) - gap - 8} class="value" text-anchor="middle">
                      {money(netValue)}
                    </text>
                  )}
                  <text x={LEFT + slot * (month + 0.5)} y={HEIGHT - 20} class="tick month-name" text-anchor="middle">
                    {slot < 28 ? monthInitials(meta.months[month].month)[0] : monthInitials(meta.months[month].month)}
                  </text>
                  {(month === 0 || meta.months[month].month.endsWith("-01")) && (
                    <text
                      x={LEFT + slot * (month + 0.5)}
                      y={HEIGHT - 4}
                      class="tick"
                      text-anchor={slot >= 34 ? "middle" : month === 0 ? "end" : "start"}
                    >
                      {meta.months[month].month.slice(0, 4)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {!empty && (
        <figcaption>
          <i class="swatch hatched" /> {monthLong(meta.months[last].month)} stops on {lastDay}:{" "}
          {money(net(slice.byMonth[last]))} net from {meta.months[last].trading_days} trading days. Compare
          it per trading day, not by total.
        </figcaption>
      )}
    </figure>
  );
}
