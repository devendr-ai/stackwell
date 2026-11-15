/**
 * Creates a local demo account with a few cards, a sandbox connection, an offer, and a bonus tracker.
 * Development only. Stop `npm run dev` first when using the embedded database (single process).
 */
import { DEMO } from "./demo-account";
import { connect } from "../src/integrations/service";
import { signUp } from "../src/services/accounts";
import { createTracker } from "../src/services/benefits";
import { createOffer } from "../src/services/offers";
import { addCatalogCard } from "../src/services/wallet";
import { addDays, today } from "../src/domain/dates";

if (process.env.DATABASE_URL && process.env.SEED_ALLOW_REMOTE !== "true") { console.error("DATABASE_URL is set. Refusing to seed demo data into a remote database (set SEED_ALLOW_REMOTE=true to override)."); process.exit(1); }
if (process.env.NODE_ENV === "production") { console.error("Refusing to seed demo data in production."); process.exit(1); }

(async () => {
  const user = await signUp(DEMO).catch((e) => { console.error(`Could not create demo user: ${e.message}`); process.exit(1); });
  const gold = await addCatalogCard(user.id, "amex-gold", { openedOn: addDays(today(), -400) });
  await addCatalogCard(user.id, "citi-double-cash");
  await addCatalogCard(user.id, "chase-freedom-flex", { openedOn: addDays(today(), -200) });
  await connect(user.id, "sandbox", "sbx_harbor", ["accounts", "balances", "transactions", "rewards", "offers_read"]);
  await createOffer(user.id, { userCardId: gold.id, merchant: "Delta Air Lines", rewardKind: "fixed_cash", rewardValue: 50, maxRewardCents: null, minSpendCents: 25000, expiresOn: addDays(today(), 6), terms: "Sample offer entered manually.", activated: true, reminderDays: null });
  await createTracker(user.id, { userCardId: gold.id, kind: "welcome_bonus", title: "Sample: 60,000 points after $6,000", rewardAmount: 60000, rewardUnit: "points", spendRequiredCents: 600000, manualSpentCents: 210000, startOn: addDays(today(), -45), deadline: addDays(today(), 45) });
  console.log(`Demo account ready: ${DEMO.email} (password is in scripts/demo-account.ts)`);
  process.exit(0);
})();
