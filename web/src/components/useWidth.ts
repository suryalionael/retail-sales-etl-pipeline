import { useLayoutEffect, useRef, useState } from "preact/hooks";

/** Width of an element in pixels, so charts can draw at real size and keep text readable. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current!;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis steps covering [low, high]. */
export function ticks(low: number, high: number, about = 4): number[] {
  const span = high - low || 1;
  const rough = span / about;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  const values: number[] = [];
  for (let value = Math.floor(low / step) * step; value < high + step; value += step) {
    values.push(value);
    if (value >= high) break;
  }
  return values;
}
