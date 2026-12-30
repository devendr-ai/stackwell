/**
 * Turns the text of one offer tile from an issuer's offers page into structured terms.
 * Kept on the server so wording fixes ship without updating the browser extension.
 * Returns null when no reward can be read; such tiles are skipped, never guessed.
 */
export type IssuerId = "amex" | "chase" | "citi" | "capital_one" | "bank_of_america" | "wells_fargo" | "us_bank";

export const ISSUERS: Record<IssuerId, { name: string; offersUrl: string; match: (issuerName: string) => boolean }> = {
  amex: { name: "American Express", offersUrl: "https://global.americanexpress.com/offers/eligible", match: (n) => /american express|amex/i.test(n) },
  chase: { name: "Chase", offersUrl: "https://secure.chase.com/web/auth/dashboard", match: (n) => /chase/i.test(n) },
  citi: { name: "Citi", offersUrl: "https://online.citi.com/US/ag/products-offers/merchantoffers", match: (n) => /^citi/i.test(n) },
  capital_one: { name: "Capital One", offersUrl: "https://myaccounts.capitalone.com/", match: (n) => /capital one/i.test(n) },
  bank_of_america: { name: "Bank of America", offersUrl: "https://secure.bankofamerica.com/login/sign-in/signOnV2Screen.go", match: (n) => /bank of america|bofa/i.test(n) },
  wells_fargo: { name: "Wells Fargo", offersUrl: "https://connect.secure.wellsfargo.com/auth/login/present", match: (n) => /wells fargo/i.test(n) },
  us_bank: { name: "U.S. Bank", offersUrl: "https://onlinebanking.usbank.com/auth/login/", match: (n) => /u\.?\s?s\.? bank/i.test(n) },
};
export const issuerIdOf = (issuerName: string): IssuerId | null => (Object.keys(ISSUERS) as IssuerId[]).find((k) => ISSUERS[k].match(issuerName)) ?? null;

export interface ParsedOffer {
  rewardKind: "percent" | "fixed_cash" | "fixed_points" | "points_per_dollar";
  rewardValue: number;
  minSpendCents: number | null;
  maxRewardCents: number | null;
  expiresOn: string | null;
}

const num = (s: string) => Number(s.replace(/,/g, ""));
const dollars = (s: string) => Math.round(num(s) * 100);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

export function parseExpiry(text: string, on: string): string | null {
  const t = text.toLowerCase();
  let m = t.match(/(?:expires?|exp\.?|ends?|valid (?:through|thru|until)|use by)\s*(?:on\s*)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return iso(+m[3], +m[1], +m[2]);
  m = t.match(/(?:expires?|exp\.?|ends?|valid (?:through|thru|until)|use by)\s*(?:on\s*)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS.includes(m[1])) return iso(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]);
  m = t.match(/(\d+)\s+days?\s+(?:left|remaining)|expires? in\s+(\d+)\s+days?/);
  if (m) {
    const d = new Date(`${on}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Number(m[1] ?? m[2]));
    return d.toISOString().slice(0, 10);
  }
  if (/expires? today|last day/.test(t)) return on;
  return null;
}

export function parseOfferText(text: string, on: string): ParsedOffer | null {
  const t = text.replace(/\s+/g, " ");
  const minM = t.match(/spend(?:ing)?\s+(?:a minimum of\s+)?\$([\d,]+(?:\.\d{2})?)\s*(?:\+|or more)?/i) ?? t.match(/(?:on|with) (?:a )?(?:purchase|purchases) of \$([\d,]+(?:\.\d{2})?)\s*(?:\+|or more)/i) ?? t.match(/\$([\d,]+(?:\.\d{2})?)\+\s*(?:purchase|spend)/i);
  const capM = t.match(/up to (?:a total of )?\$([\d,]+(?:\.\d{2})?)/i) ?? t.match(/max(?:imum)?\.? (?:of )?\$([\d,]+(?:\.\d{2})?)/i);
  const base = { minSpendCents: minM ? dollars(minM[1]) : null, maxRewardCents: capM ? dollars(capM[1]) : null, expiresOn: parseExpiry(t, on) };

  let m = t.match(/(?:earn\s+)?\+?(\d+(?:\.\d+)?)x?\s*(?:additional\s+|bonus\s+|extra\s+)?(?:membership rewards®?\s+)?(?:points?|pts|miles)\s*(?:per|for each|on every|\/)\s*(?:eligible\s+)?(?:dollar|\$1)/i);
  if (m) return { rewardKind: "points_per_dollar", rewardValue: num(m[1]), ...base, maxRewardCents: null };
  m = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:cash\s*)?(?:back|off|statement credit)/i) ?? t.match(/(?:earn|get)\s+(\d+(?:\.\d+)?)\s*%/i);
  if (m) return { rewardKind: "percent", rewardValue: num(m[1]), ...base };
  m = t.match(/(?:earn|get)\s+([\d,]{3,})\s*(?:membership rewards®?\s+|thankyou®?\s+|bonus\s+)?(?:points?|pts|miles)/i) ?? t.match(/([\d,]{3,})\s*(?:bonus\s+)?(?:points?|pts|miles)\b/i);
  if (m) return { rewardKind: "fixed_points", rewardValue: num(m[1]), ...base, maxRewardCents: null };
  m = t.match(/(?:earn|get)\s+\$([\d,]+(?:\.\d{2})?)\s*(?:cash\s*)?(?:back|statement credit|credit)?/i) ?? t.match(/\$([\d,]+(?:\.\d{2})?)\s*(?:cash\s*)?(?:back|off|statement credit)/i);
  if (m) return { rewardKind: "fixed_cash", rewardValue: num(m[1]), ...base, maxRewardCents: null };
  return null;
}

/** Cleans the merchant line from a tile: drops badges like "New" or "Online only" and trims length. */
/** Badges and labels on offer tiles that are not a merchant ("2d left", "cardArt", "In Store", "New"). */
const BADGE = /^(new|online|online only|in[- ]?store|in[- ]?store only|limited time|ending soon|expiring soon|ends soon|added|add to card|card ?art|offer|special offer|featured|\d+\s*(d|days?|h|hrs?|hours?)\s*left|last day|today only|\d+%?)$/i;
export const isBadgeMerchant = (s: string) => !s.trim() || BADGE.test(s.trim());

export function cleanMerchant(s: string): string {
  const out = s.replace(/\b(new|online only|in-store only|online|in-store|limited time|ending soon|added|add to card|card ?art)\b/gi, "").replace(/\b\d+\s*(d|days?)\s*left\b/gi, "").replace(/\s{2,}/g, " ").replace(/^[\s·•|:-]+|[\s·•|:-]+$/g, "").slice(0, 80);
  return isBadgeMerchant(out) ? "" : out;
}
