import { UserError } from "./errors";

export function dollarsToCents(v: FormDataEntryValue | string | null | undefined, field = "Amount", opts: { allowNegative?: boolean; required?: boolean } = {}): number | null {
  const raw = String(v ?? "").replace(/[$,\s]/g, "");
  if (!raw) { if (opts.required) throw new UserError(`${field} is required.`); return null; }
  const n = Number(raw);
  if (!Number.isFinite(n) || (!opts.allowNegative && n < 0) || Math.abs(n) > 10_000_000) throw new UserError(`${field} must be a valid dollar amount.`);
  return Math.round(n * 100);
}

export function isoDate(v: FormDataEntryValue | string | null | undefined, field = "Date", required = false): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) { if (required) throw new UserError(`${field} is required.`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) throw new UserError(`${field} must be a valid date.`);
  return raw;
}

export function text(v: FormDataEntryValue | null | undefined, max = 200): string {
  return String(v ?? "").trim().slice(0, max);
}

export function int(v: FormDataEntryValue | string | null | undefined, field: string, min: number, max: number): number | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new UserError(`${field} must be a whole number between ${min} and ${max}.`);
  return n;
}

export function num(v: FormDataEntryValue | string | null | undefined, field: string, min: number, max: number): number | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new UserError(`${field} must be between ${min} and ${max}.`);
  return n;
}
