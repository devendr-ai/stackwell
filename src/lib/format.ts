export const money = (cents: number | null | undefined, opts: { cents?: boolean } = {}) => {
  if (cents == null) return "—";
  const showCents = opts.cents ?? Math.abs(cents) < 100000;
  return (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: showCents ? 2 : 0, maximumFractionDigits: showCents ? 2 : 0 });
};
export const money0 = (cents: number | null | undefined) => money(cents, { cents: false });
/** Annual fee for display. Null means the issuer did not state it, which is not the same as no fee. */
export const feeLabel = (cents: number | null | undefined, style: "short" | "long" = "short") =>
  cents == null ? "fee not confirmed" : cents === 0 ? "no annual fee" : style === "short" ? `${money0(cents)}/yr` : `${money0(cents)} annual fee`;
export const pct = (n: number, digits = 1) => `${n.toFixed(digits)}%`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dateShort = (iso: string | null | undefined) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}` : "—");
export const dateTime = (d: Date | null | undefined) => (d ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
export function ago(d: Date | null | undefined, now = new Date()): string {
  if (!d) return "never";
  const m = Math.round((now.getTime() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 36) return `${Math.round(m / 60)} hr ago`;
  return `${Math.round(m / 1440)} days ago`;
}
export const inDays = (n: number | null | undefined) => (n == null ? "" : n < 0 ? `${-n}d ago` : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
export const multiplier = (x: number, kind: string) => (kind === "cash" ? `${x}%` : `${x}x`);
export const num = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-US"));
