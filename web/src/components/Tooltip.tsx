import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

export interface Tip {
  title: string;
  rows: { label: string; value: string; key?: "sales" | "returns" }[];
  note?: string;
}

interface Shown extends Tip {
  x: number;
  y: number;
}

let show: (tip: Shown | null) => void = () => {};

/** Handlers for a mark: the same tooltip on hover and on keyboard focus. */
export function tipHandlers(tip: () => Tip) {
  const open = (event: Event) => {
    const box = (event.currentTarget as Element).getBoundingClientRect();
    show({ ...tip(), x: box.left + box.width / 2, y: box.top });
  };
  const close = () => show(null);
  return { onPointerEnter: open, onPointerLeave: close, onFocus: open, onBlur: close };
}

export function showTip(tip: Tip, x: number, y: number) {
  show({ ...tip, x, y });
}
export const hideTip = () => show(null);

export function TooltipLayer() {
  const [tip, setTip] = useState<Shown | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  show = setTip;

  useEffect(() => {
    const close = () => setTip(null);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    addEventListener("scroll", close, { passive: true });
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("scroll", close);
      removeEventListener("keydown", onKey);
    };
  }, []);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!tip || !box) return;
    const { width, height } = box.getBoundingClientRect();
    const left = Math.min(Math.max(8, tip.x - width / 2), document.documentElement.clientWidth - width - 8);
    const above = tip.y - height - 10;
    box.style.left = `${left}px`;
    box.style.top = `${above > 8 ? above : tip.y + 28}px`;
  }, [tip]);

  if (!tip) return null;
  // Every mark carries the same text in its label, so screen readers skip this copy.
  return (
    <div class="tip" ref={ref} aria-hidden="true">
      <strong>{tip.title}</strong>
      {tip.rows.map((row) => (
        <div class="tip-row" key={row.label}>
          <i class={row.key ? `key ${row.key}` : "key"} />
          <span>{row.label}</span>
          <b>{row.value}</b>
        </div>
      ))}
      {tip.note && <p>{tip.note}</p>}
    </div>
  );
}

export const tipText = (tip: Tip) =>
  [tip.title, ...tip.rows.map((row) => `${row.label} ${row.value}`), tip.note].filter(Boolean).join(". ");
