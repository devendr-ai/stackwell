/**
 * Quarterly rotating categories (Discover it, Chase Freedom Flex): parsing issuer calendars into
 * Stackwell categories, and the activation state a cardholder needs each quarter.
 */
export interface QuarterEntry { title: string; categories: string[]; merchants: string[]; exclusions: string[]; activateFrom: string | null; source: string }
export type Calendar = Record<string, QuarterEntry>; // quarter ("2027-Q1") -> entry

/** Words in an issuer's category title -> Stackwell category or merchant. Unknown words are reported, never guessed. */
const WORDS: [RegExp, { category?: string; merchant?: string }][] = [
  [/restaurant|dining/i, { category: "dining" }],
  [/grocery|supermarket/i, { category: "groceries" }],
  [/gas station|\bgas\b|fuel/i, { category: "gas" }],
  [/ev charging/i, { category: "ev_charging" }],
  [/home improvement/i, { category: "home_improvement" }],
  [/department store/i, { category: "department_stores" }],
  [/utilit/i, { category: "utilities" }],
  [/entertainment/i, { category: "entertainment" }],
  [/drug ?store|pharmac/i, { category: "drugstores" }],
  [/wholesale club/i, { category: "wholesale_clubs" }],
  [/streaming/i, { category: "streaming" }],
  [/fitness|gym/i, { category: "fitness" }],
  [/public transit|transit/i, { category: "transit" }],
  [/rideshare|uber|lyft/i, { category: "rideshare" }],
  [/travel/i, { category: "travel" }],
  [/hotel/i, { category: "hotels" }],
  [/amazon/i, { merchant: "amazon" }],
  [/target/i, { merchant: "target" }],
  [/walmart/i, { merchant: "walmart" }],
  [/paypal/i, { merchant: "paypal" }],
  [/whole foods/i, { merchant: "whole_foods" }],
];

export function mapTitle(title: string): { categories: string[]; merchants: string[]; unmapped: string[] } {
  const parts = title.split(/,|\band\b|&|\|/i).map((p) => p.trim()).filter(Boolean);
  const categories = new Set<string>(), merchants = new Set<string>(), unmapped: string[] = [];
  for (const p of parts) {
    const hit = WORDS.find(([re]) => re.test(p));
    if (!hit) { unmapped.push(p); continue; }
    if (hit[1].category) categories.add(hit[1].category);
    if (hit[1].merchant) merchants.add(hit[1].merchant);
  }
  return { categories: [...categories], merchants: [...merchants], unmapped };
}

const MONTHS: Record<string, number> = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function isoFrom(s: string | null | undefined): string | null {
  const m = s?.match(/([a-z]+)\s+(\d{1,2}),\s*(\d{4})/i);
  if (!m || !MONTHS[m[1].toLowerCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
export const quarterOfIso = (iso: string) => `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;

interface DiscoverQuarter { title?: string | null; defaultOffer?: boolean; qualificationStartDate?: string | null; preEnrollmentStartDate?: string | null; disclosureUnenrolled?: string | null }

/** Discover's public offer-categories feed -> calendar entries. Placeholder quarters ("defaultOffer") are skipped. */
export function parseDiscoverFeed(json: { quarters?: DiscoverQuarter[] }, source: string): { calendar: Calendar; unmapped: string[] } {
  const calendar: Calendar = {};
  const unmapped: string[] = [];
  for (const q of json.quarters ?? []) {
    if (q.defaultOffer || !q.title) continue;
    const start = isoFrom(q.qualificationStartDate);
    if (!start) continue;
    const mapped = mapTitle(q.title);
    unmapped.push(...mapped.unmapped);
    const exclusions = /walmart or target are not eligible|excluding walmart and target/i.test(q.disclosureUnenrolled ?? "") ? ["walmart", "target"] : [];
    calendar[quarterOfIso(start)] = { title: q.title, categories: mapped.categories, merchants: mapped.merchants, exclusions, activateFrom: isoFrom(q.preEnrollmentStartDate), source };
  }
  return { calendar, unmapped };
}

/** Activation is remembered per quarter so next quarter can be activated early without losing this one. */
export const activationKey = (ruleKey: string, quarter: string) => `${ruleKey}@${quarter}`;
export function isActivated(activations: Record<string, string>, ruleKey: string, quarter: string): boolean {
  return activations[ruleKey] === quarter || activations[activationKey(ruleKey, quarter)] === quarter;
}

export function nextQuarter(q: string): string {
  const [y, n] = [Number(q.slice(0, 4)), Number(q.slice(6))];
  return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`;
}
export function quarterLabel(q: string): string {
  const n = Number(q.slice(6));
  return `${["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"][n - 1]} ${q.slice(0, 4)}`;
}
export function quarterEnd(q: string): string {
  const y = q.slice(0, 4), n = Number(q.slice(6));
  return `${y}-${["03-31", "06-30", "09-30", "12-31"][n - 1]}`;
}
