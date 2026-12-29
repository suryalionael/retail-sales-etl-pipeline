import { useState } from "preact/hooks";
import { WEEKDAYS, count, hour, percent } from "../format";
import type { Slice } from "../model";
import { hideTip, showTip } from "./Tooltip";

const FIRST = 6;
const HOURS = Array.from({ length: 15 }, (_, i) => FIRST + i);

export function Arrivals({ slice }: { slice: Slice }) {
  const [active, setActive] = useState<[number, number]>([3, 12]);
  const grid = slice.arrivals;
  const top = Math.max(1, ...grid.flat());
  const step = (value: number) => (value === 0 ? 0 : Math.ceil((value / top) * 5));

  let best = [0, 0];
  let midday = 0;
  grid.forEach((row, day) =>
    row.forEach((value, h) => {
      if (value > grid[best[0]][best[1]]) best = [day, h];
      if (h >= 10 && h < 15) midday += value;
    }),
  );

  const show = (cell: Element, day: number, h: number) => {
    const box = cell.getBoundingClientRect();
    showTip(
      { title: `${WEEKDAYS[day]}, ${hour(h)} to ${hour(h + 1)}`, rows: [{ label: "Orders", value: count(grid[day][h]) }] },
      box.left + box.width / 2,
      box.top,
    );
  };
  const move = (event: KeyboardEvent) => {
    const by: Record<string, [number, number]> = {
      ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
    };
    const delta = by[event.key];
    if (!delta) return;
    event.preventDefault();
    const day = Math.min(6, Math.max(0, active[0] + delta[0]));
    const h = Math.min(FIRST + HOURS.length - 1, Math.max(FIRST, active[1] + delta[1]));
    setActive([day, h]);
    (event.currentTarget as Element).querySelector<HTMLElement>(`[data-cell="${day}-${h}"]`)?.focus();
  };

  return (
    <section class="panel">
      <h3>When orders arrive</h3>
      {slice.orders === 0 ? (
        <p class="empty">No orders match these filters.</p>
      ) : (
        <>
          <p class="takeaway">
            {percent(midday / slice.orders)} of orders land between 10:00 and 15:00. The busiest hour is{" "}
            {WEEKDAYS[best[0]]} at {hour(best[1])}.
          </p>
          <table class="heat" onKeyDown={move} onPointerLeave={hideTip}>
            <caption class="sr">Number of orders by weekday and hour. Use the arrow keys to move between cells.</caption>
            <thead>
              <tr>
                <td />
                {HOURS.map((h) => (
                  <th key={h} scope="col">
                    <span class={h % 3 === 0 ? "" : "sr"}>{hour(h)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {WEEKDAYS.map((name, day) => (
                <tr key={name}>
                  <th scope="row">{name.slice(0, 3)}</th>
                  {HOURS.map((h) => (
                    <td key={h}>
                      <span
                        class={`cell level-${step(grid[day][h])}`}
                        data-cell={`${day}-${h}`}
                        tabIndex={active[0] === day && active[1] === h ? 0 : -1}
                        onPointerEnter={(event) => show(event.currentTarget, day, h)}
                        onFocus={(event) => show(event.currentTarget, day, h)}
                        onBlur={hideTip}
                      >
                        <span class="sr">{grid[day][h]}</span>
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p class="legend">
            <span>None <i class="swatch level-0" /></span>
            <span class="ramp">
              Fewer {[1, 2, 3, 4, 5].map((level) => <i key={level} class={`swatch level-${level}`} />)} {count(top)} orders
            </span>
          </p>
          <p class="note">The file has no Saturday orders at all. It does not say why.</p>
        </>
      )}
    </section>
  );
}
