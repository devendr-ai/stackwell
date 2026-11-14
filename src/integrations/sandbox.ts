/**
 * Sandbox provider: deterministic simulated data that exercises the whole connection lifecycle
 * (connect, sync, transient failure, retry, consent expiry, outage, revocation) with no credentials
 * and no real institution. Everything it produces is stored with data_source = "sandbox" and labeled in the UI.
 */
import { addDays, iso } from "@/domain/dates";
import { MERCHANTS } from "@/domain/merchants";
import { ProviderError, type AccountSnapshot, type DiscoveredAccount, type FinancialDataProvider, type Institution, type ProviderOffer, type ProviderTransaction, type Scope } from "./types";

interface Token { inst: string; nonce: string; issued: string }

const INSTITUTIONS: (Institution & { accounts: { id: string; catalogId: string; name: string; mask: string; limit: number }[] })[] = [
  { id: "sbx_harbor", name: "Harbor Bank", note: "Healthy connection. Syncs succeed every time.", accounts: [
    { id: "hb-1", catalogId: "chase-sapphire-preferred", name: "Travel Rewards Visa", mask: "4417", limit: 1200000 },
    { id: "hb-2", catalogId: "amex-blue-cash-preferred", name: "Everyday Cash Card", mask: "9003", limit: 800000 },
  ] },
  { id: "sbx_tidewater", name: "Tidewater Credit Union", note: "Intermittent failures. Every other sync fails with a temporary error, then recovers on retry.", accounts: [
    { id: "tw-1", catalogId: "citi-double-cash", name: "Flat Cash Mastercard", mask: "2210", limit: 600000 },
  ] },
  { id: "sbx_northgate", name: "Northgate Bank", note: "Consent expires. The first sync works; later syncs require you to reconnect.", accounts: [
    { id: "ng-1", catalogId: "capital-one-venture-x", name: "Premium Miles Card", mask: "7781", limit: 2500000 },
  ] },
  { id: "sbx_summit", name: "Summit Card Services", note: "Outage. The institution is unreachable, so every sync fails.", accounts: [
    { id: "sm-1", catalogId: "wells-fargo-autograph", name: "Autograph-style Card", mask: "5150", limit: 500000 },
  ] },
];

/** In-memory behavior state for the simulated institutions. Reset in tests via `sandboxControl.reset()`. */
const calls = new Map<string, number>();
const revoked = new Set<string>();
const activated = new Set<string>();
export const sandboxControl = { reset() { calls.clear(); revoked.clear(); activated.clear(); } };

const encode = (t: Token) => "sbx." + Buffer.from(JSON.stringify(t)).toString("base64url");
function decode(token: string): Token {
  try {
    if (!token.startsWith("sbx.")) throw new Error();
    return JSON.parse(Buffer.from(token.slice(4), "base64url").toString("utf8"));
  } catch { throw new ProviderError("REAUTH_REQUIRED", "Sandbox access token is not valid."); }
}

/** Small deterministic PRNG (mulberry32) so the same account always produces the same history. */
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Applies each simulated institution's failure behavior. `op` counts only data fetches, once per sync. */
function gate(token: string, countsAsSync: boolean): Token {
  const t = decode(token);
  if (revoked.has(t.nonce)) throw new ProviderError("REAUTH_REQUIRED", "Access was revoked. Reconnect to continue.");
  const n = (calls.get(t.nonce) ?? 0) + (countsAsSync ? 1 : 0);
  if (countsAsSync) calls.set(t.nonce, n);
  if (t.inst === "sbx_summit") throw new ProviderError("INSTITUTION_DOWN", "Summit Card Services is not responding (simulated outage).");
  if (t.inst === "sbx_tidewater" && countsAsSync && n % 2 === 1) throw new ProviderError("TRANSIENT", "Temporary error from Tidewater Credit Union (simulated). Retrying usually works.");
  if (t.inst === "sbx_northgate" && n > 1) throw new ProviderError("REAUTH_REQUIRED", "Northgate Bank consent has expired (simulated). Reconnect to resume syncing.");
  return t;
}

const inst = (id: string) => {
  const i = INSTITUTIONS.find((x) => x.id === id);
  if (!i) throw new ProviderError("UNSUPPORTED", "Unknown sandbox institution.");
  return i;
};

const SPEND_MERCHANTS = ["whole_foods", "kroger", "trader_joes", "starbucks", "chipotle", "doordash", "shell", "chevron", "amazon", "target", "netflix", "spotify", "uber", "delta", "marriott", "cvs", "home_depot", "costco", "verizon", "ticketmaster"];
const RANGES: Record<string, [number, number]> = { groceries: [35, 180], dining: [8, 70], food_delivery: [18, 60], gas: [30, 75], online_shopping: [15, 220], superstores: [20, 160], streaming: [10, 23], rideshare: [9, 45], flights: [180, 620], hotels: [140, 480], drugstores: [8, 60], home_improvement: [25, 300], wholesale_clubs: [60, 280], utilities: [60, 140], entertainment: [30, 190] };

export const sandboxProvider: FinancialDataProvider = {
  info: {
    id: "sandbox",
    name: "Stackwell Sandbox",
    kind: "sandbox",
    status: "available",
    statusNote: "Simulated institutions and data for trying the full connection flow. Not connected to any real bank or card.",
    capabilities: ["accounts", "balances", "transactions", "rewards", "offers_read", "offers_activate"],
    description: "Built-in simulator. Four institutions with different behaviors: healthy, intermittent failures, expiring consent, and outage.",
  },
  async institutions() { return INSTITUTIONS.map(({ id, name, note }) => ({ id, name, note })); },
  async connect(institutionId: string, _scopes: Scope[]) {
    void _scopes;
    const i = inst(institutionId);
    return { accessToken: encode({ inst: i.id, nonce: crypto.randomUUID(), issued: iso(new Date()) }), institutionName: i.name };
  },
  async discoverAccounts(token): Promise<DiscoveredAccount[]> {
    const t = decode(token);
    return inst(t.inst).accounts.map((a) => ({ externalId: a.id, name: a.name, mask: a.mask, suggestedCatalogId: a.catalogId }));
  },
  async fetchSnapshots(token): Promise<AccountSnapshot[]> {
    const t = gate(token, true);
    return inst(t.inst).accounts.map((a) => {
      const r = rng(a.id + "snap");
      const balance = Math.round(a.limit * (0.06 + r() * 0.3));
      const statement = Math.round(balance * (0.6 + r() * 0.35));
      const today = iso(new Date());
      return { externalId: a.id, creditLimitCents: a.limit, balanceCents: balance, statementBalanceCents: statement, minimumPaymentCents: Math.max(4000, Math.round(statement * 0.02)), dueDate: addDays(today, 4 + Math.floor(r() * 20)), autopay: r() > 0.5 ? "statement" : "off", rewardBalance: Math.round(8000 + r() * 90000) };
    });
  },
  async fetchTransactions(token, since): Promise<ProviderTransaction[]> {
    const t = gate(token, false);
    const out: ProviderTransaction[] = [];
    const today = iso(new Date());
    for (const a of inst(t.inst).accounts) {
      for (let d = since > addDays(today, -120) ? since : addDays(today, -120); d <= today; d = addDays(d, 1)) {
        const r = rng(a.id + d);
        const count = r() < 0.45 ? 0 : r() < 0.7 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const pick = SPEND_MERCHANTS[Math.floor(r() * SPEND_MERCHANTS.length)];
          const m = MERCHANTS.find((x) => x.id === pick)!;
          const [lo, hi] = RANGES[m.category] ?? [10, 90];
          out.push({ externalId: `${a.id}-${d}-${k}`, accountExternalId: a.id, postedOn: d, merchant: m.name, merchantId: m.id, category: m.category, amountCents: Math.round((lo + r() * (hi - lo)) * 100) });
        }
      }
    }
    return out;
  },
  async fetchOffers(token): Promise<ProviderOffer[]> {
    const t = gate(token, false);
    const defs: Omit<ProviderOffer, "externalId" | "accountExternalId" | "expiresOn" | "activated">[] = [
      { merchant: "Starbucks", rewardKind: "percent", rewardValue: 10, maxRewardCents: 800, minSpendCents: null, terms: "Simulated offer. One use, in-store or app purchases." },
      { merchant: "Lowe's", rewardKind: "fixed_cash", rewardValue: 20, maxRewardCents: null, minSpendCents: 10000, terms: "Simulated offer. Spend $100 or more in one purchase." },
      { merchant: "Hilton", rewardKind: "percent", rewardValue: 15, maxRewardCents: 6000, minSpendCents: 25000, terms: "Simulated offer. Stays booked directly with the hotel." },
      { merchant: "Instacart", rewardKind: "fixed_cash", rewardValue: 10, maxRewardCents: null, minSpendCents: 5000, terms: "Simulated offer. Spend $50 or more." },
    ];
    return inst(t.inst).accounts.flatMap((a, ai) => defs.filter((_, i) => (i + ai) % 2 === 0 || ai === 0).map((d, i) => {
      const externalId = `${a.id}-offer-${d.merchant.toLowerCase().replace(/[^a-z]/g, "")}`;
      return { ...d, externalId, accountExternalId: a.id, expiresOn: addDays(t.issued, 5 + i * 12), activated: activated.has(`${t.nonce}:${externalId}`) };
    }));
  },
  async activateOffer(token, externalOfferId) {
    const t = gate(token, false);
    activated.add(`${t.nonce}:${externalOfferId}`);
  },
  async revoke(token) {
    try { revoked.add(decode(token).nonce); } catch { /* already unusable */ }
  },
};
