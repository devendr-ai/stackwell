/** Input guards that keep sensitive card data out of the system entirely. */

function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/** True when free text contains something that looks like a full card number (13–19 digits passing Luhn, allowing spaces/dashes). */
export function containsCardNumber(text: string | null | undefined): boolean {
  if (!text) return false;
  const runs = text.match(/\d(?:[ -]?\d){12,18}/g) ?? [];
  return runs.some((r) => { const d = r.replace(/[ -]/g, ""); return d.length >= 13 && d.length <= 19 && luhn(d); });
}

export function assertNoCardNumber(fields: Record<string, string | null | undefined>): void {
  for (const [name, value] of Object.entries(fields)) {
    if (containsCardNumber(value)) throw new SensitiveDataError(`"${name}" looks like a full card number. Stackwell never stores card numbers — use the last 4 digits only.`);
  }
}

export function normalizeLast4(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (!/^\d{4}$/.test(v)) throw new SensitiveDataError("Last 4 must be exactly four digits. Do not enter the full card number.");
  return v;
}

export class SensitiveDataError extends Error {}
