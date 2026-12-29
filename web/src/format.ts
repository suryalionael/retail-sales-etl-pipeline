import { OUTSIDE_UK, ALL } from "./model";

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const signed = (value: number, text: string) => (value < 0 ? `−${text}` : text);

export const count = (value: number) => signed(value, whole.format(Math.abs(value)));

/** £9.77m, £283k, £940 */
export function money(pence: number): string {
  const pounds = Math.abs(pence) / 100;
  if (pounds >= 999_500) return signed(pence, `£${(pounds / 1e6).toFixed(2)}m`);
  if (pounds >= 9_950) return signed(pence, `£${whole.format(pounds / 1e3)}k`);
  return signed(Math.round(pence / 100), `£${whole.format(pounds)}`);
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** A count that opens a sentence. */
export const countWord = (value: number) => WORDS[value] ?? count(value);

export const poundsWhole = (pence: number) =>
  signed(Math.round(pence / 100), `£${whole.format(Math.abs(pence) / 100)}`);

export const poundsExact = (pounds: number) =>
  signed(pounds, `£${exact.format(Math.abs(pounds))}`);

export function percent(share: number): string {
  if (share !== 0 && Math.abs(share) < 0.001) return share < 0 ? "above −0.1%" : "under 0.1%";
  const digits = Math.abs(share) < 0.1 ? 1 : 0;
  return signed(share, `${(Math.abs(share) * 100).toFixed(digits)}%`);
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const split = (month: string) => month.split("-").map(Number) as [number, number];
export const monthInitials = (month: string) => SHORT[split(month)[1] - 1];
export const monthShort = (month: string) => `${monthInitials(month)} ${split(month)[0]}`;
export const monthLong = (month: string) => `${LONG[split(month)[1] - 1]} ${split(month)[0]}`;

const COUNTRY: Record<string, string> = { EIRE: "Ireland", RSA: "South Africa", Unspecified: "Not stated" };

export function marketName(market: string): string {
  if (market === ALL) return "All markets";
  if (market === OUTSIDE_UK) return "Outside the UK";
  return COUNTRY[market] ?? market;
}

/** The source shouts its product names. */
export const productName = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1).toLowerCase().replace(/\s+/g, " ");

export const WEEKDAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];

export const hour = (value: number) => `${String(value).padStart(2, "0")}:00`;
