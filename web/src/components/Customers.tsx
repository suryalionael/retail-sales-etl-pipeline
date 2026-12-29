import { useState } from "preact/hooks";
import { count, money, percent } from "../format";
import { net, topShare, type Slice } from "../model";
import { useWidth } from "./useWidth";

const HEIGHT = 250;
const LEFT = 44;
const RIGHT = 10;
const TOP = 12;
const BOTTOM = 34;

export function Customers({ slice }: { slice: Slice }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [percentile, setPercentile] = useState(10);
  const { ranked, anonymousNet, oneOrder, withOrder } = slice.customers;
  const chosen = topShare(ranked, percentile);
  const total = net(slice.total);
  // The share is measured for whole customers, so the marker goes where they are.
  const at = chosen.count / Math.max(1, ranked.length);

  const x = (share: number) => LEFT + share * (width - LEFT - RIGHT);
  const y = (share: number) => TOP + (1 - share) * (HEIGHT - TOP - BOTTOM);
  const path = curve(ranked)
    .map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)} ${y(b).toFixed(1)}`)
    .join("");

  return (
    <section class="panel">
      <h3>How much depends on a few customers</h3>
      {ranked.length < 5 ? (
        <p class="empty">
          {ranked.length === 0 ? "No" : `Only ${ranked.length}`} identified customers match, too few to
          compare.
        </p>
      ) : (
        <>
          <p class="takeaway" aria-live="polite">
            The top {percentile}% ({count(chosen.count)} of {count(ranked.length)} customers) bought{" "}
            {percent(chosen.share)} of net sales that carry a customer ID.
          </p>
          <div ref={ref} class="plot">
            {width > 0 && (
              <svg width={width} height={HEIGHT} role="img" aria-label={`Cumulative share of net sales by customers ranked by spend. The top ${percentile}% bought ${percent(chosen.share)}.`}
                onPointerMove={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  const share = (event.clientX - box.left - LEFT) / (width - LEFT - RIGHT);
                  setPercentile(Math.min(100, Math.max(1, Math.round(share * 100))));
                }}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((share) => (
                  <g key={share}>
                    <line x1={LEFT} x2={width - RIGHT} y1={y(share)} y2={y(share)} class={share === 0 ? "base" : "grid"} />
                    <text x={LEFT - 8} y={y(share) + 4} class="tick" text-anchor="end">{share * 100}%</text>
                    <text x={x(share)} y={HEIGHT - 14} class="tick" text-anchor={share === 1 ? "end" : "middle"}>{share * 100}%</text>
                  </g>
                ))}
                <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} class="reference" />
                <text x={x(0.66)} y={y(0.6)} class="tick">Equal spend</text>
                <path d={path} class="line-sales" />
                <line x1={x(at)} x2={x(at)} y1={y(chosen.share)} y2={y(0)} class="cross" />
                <circle cx={x(at)} cy={y(chosen.share)} r="6" class="dot" />
              </svg>
            )}
          </div>
          <label class="slider">
            <span>Top share of customers: {percentile}%</span>
            <input type="range" min="1" max="100" value={percentile} onInput={(event) => setPercentile(Number(event.currentTarget.value))} />
          </label>
          <p class="note">
            {percent(oneOrder / Math.max(1, withOrder))} of them placed a single order.{" "}
            {total > 0 && anonymousNet > 0 && `${money(anonymousNet)} of net sales (${percent(anonymousNet / total)}) carries no customer ID and is left out here.`}
          </p>
        </>
      )}
    </section>
  );
}

/** Up to 101 points of the cumulative share, from (0, 0) to (1, 1). */
function curve(ranked: number[]): [number, number][] {
  const total = ranked.reduce((a, b) => a + b, 0);
  const every = Math.max(1, Math.floor(ranked.length / 200));
  const points: [number, number][] = [[0, 0]];
  let sum = 0;
  ranked.forEach((value, i) => {
    sum += value;
    if ((i + 1) % every === 0 || i === ranked.length - 1) points.push([(i + 1) / ranked.length, sum / total]);
  });
  return points;
}
