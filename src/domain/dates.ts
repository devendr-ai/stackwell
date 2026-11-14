/** Date helpers on ISO yyyy-mm-dd strings, all in UTC to keep period math deterministic. */

export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const today = () => iso(new Date());
export const parse = (s: string) => new Date(s + "T00:00:00Z");

export function addDays(s: string, n: number): string {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Adds months, clamping the day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(s: string, n: number): string {
  const d = parse(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d);
}

export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

export function quarterOf(s: string): string {
  const d = parse(s);
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

/** Start (inclusive) of the calendar month/quarter/half/year containing `s`. */
export function calendarStart(s: string, unit: "month" | "quarter" | "half" | "year"): string {
  const d = parse(s);
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth();
  const startMonth = unit === "month" ? mo : unit === "quarter" ? Math.floor(mo / 3) * 3 : unit === "half" ? Math.floor(mo / 6) * 6 : 0;
  return iso(new Date(Date.UTC(y, startMonth, 1)));
}

export const unitMonths = { month: 1, quarter: 3, half: 6, year: 12 } as const;
