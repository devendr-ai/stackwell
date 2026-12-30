"use server";
import { redirect } from "next/navigation";
import { editAndPublish, reviewChangeRequest, runImport, submitCorrection } from "@/catalog/service";
import { CatalogSourceDisabledError } from "@/catalog/adapter";
import { CATEGORIES, isKnownCategory } from "@/domain/categories";
import { quarterOf, today } from "@/domain/dates";
import type { Verification } from "@/domain/types";
import { activateOfferViaProvider, connect, listConnections, reconnect, revokeAllConnections, revokeConnection, syncNow } from "@/integrations/service";
import type { Scope } from "@/integrations/types";
import { handlers, tick } from "@/jobs/handlers";
import { retryDeadJob, runDueJobs } from "@/jobs/queue";
import { act, safeMessage, withParam } from "@/lib/action";
import { hideDoNext } from "@/services/do-next";
import { UserError } from "@/lib/errors";
import { dollarsToCents, int, isoDate, num, text } from "@/lib/parse";
import { clearSessionCookie, requireAdmin, requireUser } from "@/lib/session";
import { markRead, scanReminders } from "@/notifications/service";
import { changePassword, deleteAccount, revokeAllSessions, updateSettings } from "@/services/accounts";
import { inferSpendingProfile } from "@/services/analytics";
import { addExtraBenefit, createTracker, deleteBenefitUsage, deleteTracker, logBenefitUsage, removeExtraBenefit, setBenefitState, updateTracker } from "@/services/benefits";
import { createOffer, deleteOffer, setOfferStatus, updateOfferFlags } from "@/services/offers";
import { confirmActivation, getWallet, identifyCard, mergeLinkedCard, addCatalogCard, addCustomCard, addManualTransaction, deleteManualTransaction, removeCard, setRuleSelection, updateCardDetails, updateManualSnapshot } from "@/services/wallet";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const on = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";

/* ------------------------------- wallet ------------------------------- */

export async function addCatalogCardAction(f: FormData) {
  await act(f, "/wallet/add", async (u) => {
    const row = await addCatalogCard(u.id, str(f, "catalogCardId"), { nickname: text(f.get("nickname"), 60), last4: text(f.get("last4"), 20), openedOn: isoDate(f.get("openedOn"), "Open date") });
    return { to: `/wallet/${row.id}`, msg: "Card added to your wallet." };
  });
}

/** Bank-first flow: add several cards from one issuer in one step. */
export async function addBankCardsAction(f: FormData) {
  await act(f, "/accounts/add", async (u) => {
    const ids = [...new Set(f.getAll("catalogCardId").map(String))].slice(0, 20);
    if (!ids.length) throw new UserError("Select at least one card.");
    for (const id of ids) await addCatalogCard(u.id, id);
    return { to: "/accounts", msg: `${ids.length} card${ids.length === 1 ? "" : "s"} added. Add balances and open dates on each card page when you are ready.` };
  });
}

export async function addCustomCardAction(f: FormData) {
  await act(f, "/wallet/add?tab=custom", async (u) => {
    const bonuses = [0, 1, 2, 3].map((i) => ({ category: str(f, `bonusCategory${i}`), multiplier: num(f.get(`bonusRate${i}`), "Bonus rate", 0, 30) ?? 0 }));
    const row = await addCustomCard(u.id, {
      name: text(f.get("name"), 80), issuerName: text(f.get("issuerName"), 60), programId: str(f, "programId"), network: text(f.get("network"), 20),
      annualFeeCents: dollarsToCents(f.get("annualFee"), "Annual fee") ?? 0, baseRate: num(f.get("baseRate"), "Base rate", 0, 20) ?? 1, bonuses,
      nickname: text(f.get("nickname"), 60), last4: text(f.get("last4"), 20), openedOn: isoDate(f.get("openedOn"), "Open date"),
    });
    return { to: `/wallet/${row.id}`, msg: "Custom card added." };
  });
}

export async function updateCardAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    await updateCardDetails(u.id, id, { nickname: text(f.get("nickname"), 60), last4: text(f.get("last4"), 20), openedOn: isoDate(f.get("openedOn"), "Open date"), closedOn: isoDate(f.get("closedOn"), "Closed date"), feeRenewsOn: isoDate(f.get("feeRenewsOn"), "Renewal date") });
    return "Card details saved.";
  });
}

export async function toggleActiveAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    const active = str(f, "active") === "true";
    await updateCardDetails(u.id, id, { isActive: active });
    return active ? "Card marked active." : "Card marked inactive. It is excluded from recommendations and reminders.";
  });
}

async function nextUnidentified(userId: string) {
  return (await getWallet(userId)).find((w) => w.isCustom && !!w.uc.connectionId)?.uc.id ?? null;
}

export async function identifyCardAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    await identifyCard(u.id, id, str(f, "catalogCardId"));
    if (str(f, "_back") === "/accounts") return "Card set.";
    const next = await nextUnidentified(u.id);
    return next ? { to: `/wallet/${next}`, msg: "Card set. One more synced card to identify:" } : "Card type set. Rates, benefits, and picture now come from the catalog.";
  });
}

/** Remove one or more cards and return to the page the request came from (Accounts tiles). */
export async function mergeCardAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    const into = str(f, "manualId");
    await mergeLinkedCard(u.id, id, into);
    if (str(f, "_back") === "/accounts") return "Merged. That card now syncs from your bank and keeps its history.";
    const next = await nextUnidentified(u.id);
    return next ? { to: `/wallet/${next}`, msg: "Merged. Next synced card to identify:" } : { to: `/wallet/${into}`, msg: "Merged. This card now syncs from your bank and keeps its earlier history." };
  });
}

export async function removeCardsAction(f: FormData) {
  await act(f, "/accounts", async (u) => {
    const ids = [...new Set(f.getAll("id").map(String))].slice(0, 50);
    if (!ids.length) throw new UserError("Choose a card to remove.");
    for (const id of ids) await removeCard(u.id, id);
    return `${ids.length} card${ids.length === 1 ? "" : "s"} removed, along with their offers, transactions, and benefit history.`;
  });
}

export async function removeCardAction(f: FormData) {
  await act(f, "/wallet", async (u) => {
    await removeCard(u.id, str(f, "id"));
    return { to: "/wallet", msg: "Card removed, along with its offers, transactions, and benefit history." };
  });
}

export async function snapshotAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    const autopay = str(f, "autopay");
    await updateManualSnapshot(u.id, id, {
      creditLimitCents: dollarsToCents(f.get("creditLimit"), "Credit limit"), balanceCents: dollarsToCents(f.get("balance"), "Balance", { allowNegative: true }),
      statementBalanceCents: dollarsToCents(f.get("statementBalance"), "Statement balance", { allowNegative: true }), minimumPaymentCents: dollarsToCents(f.get("minimumPayment"), "Minimum payment"),
      dueDate: isoDate(f.get("dueDate"), "Due date"), autopay: (["unknown", "off", "minimum", "statement", "full"] as const).find((a) => a === autopay) ?? "unknown",
      rewardBalance: int(f.get("rewardBalance"), "Reward balance", 0, 100_000_000),
    });
    return "Account details saved (manual entry).";
  });
}

export async function selectionAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    const cats = f.getAll("categories").map(String).filter(isKnownCategory);
    await setRuleSelection(u.id, id, str(f, "ruleKey"), cats, on(f, "confirmActivated") ? quarterOf(today()) : null);
    return "Category selection saved.";
  });
}

export async function addTxnAction(f: FormData) {
  const id = str(f, "id");
  await act(f, `/wallet/${id}`, async (u) => {
    await addManualTransaction(u.id, id, { postedOn: isoDate(f.get("postedOn"), "Date", true)!, merchant: text(f.get("merchant"), 80), category: str(f, "category"), amountCents: dollarsToCents(f.get("amount"), "Amount", { required: true })! });
    return "Transaction added.";
  });
}

export async function deleteTxnAction(f: FormData) {
  await act(f, "/wallet", async (u) => { await deleteManualTransaction(u.id, str(f, "txnId")); return "Transaction deleted."; });
}

export async function correctionAction(f: FormData) {
  await act(f, "/wallet", async (u) => { await submitCorrection(u.id, str(f, "catalogCardId"), text(f.get("note"), 2000)); return "Thanks. Your report is in the review queue; the catalog is unchanged until an editor reviews it."; });
}

/* ------------------------------- offers ------------------------------- */

export async function createOfferAction(f: FormData) {
  await act(f, "/offers", async (u) => {
    const kind = str(f, "rewardKind");
    await createOffer(u.id, {
      userCardId: str(f, "userCardId"), merchant: text(f.get("merchant"), 80), rewardKind: (["percent", "fixed_cash", "fixed_points", "points_per_dollar"] as const).find((k) => k === kind) ?? "percent",
      rewardValue: num(f.get("rewardValue"), "Reward value", 0, 1_000_000) ?? 0, maxRewardCents: dollarsToCents(f.get("maxReward"), "Maximum reward"), minSpendCents: dollarsToCents(f.get("minSpend"), "Minimum spend"),
      expiresOn: isoDate(f.get("expiresOn"), "Expiration"), terms: text(f.get("terms"), 400), activated: on(f, "activated"), reminderDays: int(f.get("reminderDays"), "Reminder", 0, 60),
    });
    return { to: "/offers", msg: "Offer saved (manual entry)." };
  });
}

export async function offerStatusAction(f: FormData) {
  await act(f, "/offers", async (u) => {
    const id = str(f, "id");
    const status = str(f, "status");
    if (str(f, "via") === "provider") { await activateOfferViaProvider(u.id, id); return "Offer activated through the connection."; }
    if (status !== "available" && status !== "activated" && status !== "used") throw new UserError("Unknown status.");
    await setOfferStatus(u.id, id, status);
    return status === "activated" ? "Marked as activated. Stackwell only records this; make sure it is activated with your issuer." : status === "used" ? "Marked as used." : "Marked as not activated.";
  });
}

export async function offerFlagAction(f: FormData) {
  await act(f, "/offers", async (u) => {
    const id = str(f, "id");
    if (f.has("favorite")) await updateOfferFlags(u.id, id, { favorite: str(f, "favorite") === "true" });
    else await updateOfferFlags(u.id, id, { reminderDays: int(f.get("reminderDays"), "Reminder", 0, 60) });
    return "Offer updated.";
  });
}

export async function deleteOfferAction(f: FormData) {
  await act(f, "/offers", async (u) => { await deleteOffer(u.id, str(f, "id")); return "Offer deleted."; });
}

/* ------------------------------ benefits ------------------------------ */

export async function logUsageAction(f: FormData) {
  await act(f, "/benefits", async (u) => {
    await logBenefitUsage(u.id, str(f, "userCardId"), str(f, "benefitKey"), { usedOn: isoDate(f.get("usedOn"), "Date", true)!, amountCents: dollarsToCents(f.get("amount"), "Amount", { required: true })!, note: text(f.get("note"), 300) });
    return "Usage recorded.";
  });
}

export async function deleteUsageAction(f: FormData) {
  await act(f, "/benefits", async (u) => { await deleteBenefitUsage(u.id, str(f, "id")); return "Usage entry removed."; });
}

export async function benefitStateAction(f: FormData) {
  await act(f, "/benefits", async (u) => {
    const patch: { enrolled?: boolean; hidden?: boolean; reminderDays?: number | null } = {};
    if (f.has("enrolled")) patch.enrolled = str(f, "enrolled") === "true";
    if (f.has("hidden")) patch.hidden = str(f, "hidden") === "true";
    if (f.has("reminderDays")) patch.reminderDays = int(f.get("reminderDays"), "Reminder", 0, 90);
    await setBenefitState(u.id, str(f, "userCardId"), str(f, "benefitKey"), patch);
    return "Benefit updated.";
  });
}

export async function addExtraBenefitAction(f: FormData) {
  await act(f, "/benefits", async (u) => {
    const period = str(f, "period");
    const oneTime = period === "once";
    await addExtraBenefit(u.id, str(f, "userCardId"), {
      name: text(f.get("name"), 80), amountCents: dollarsToCents(f.get("amount"), "Value", { required: true })!, isOneTime: oneTime,
      periodUnit: oneTime ? null : (["month", "quarter", "half", "year"] as const).find((p) => p === period) ?? "year", anchor: oneTime ? null : str(f, "anchor") === "anniversary" ? "anniversary" : "calendar",
    });
    return "Benefit added to this card.";
  });
}

export async function removeExtraBenefitAction(f: FormData) {
  await act(f, "/benefits", async (u) => { await removeExtraBenefit(u.id, str(f, "userCardId"), str(f, "benefitKey")); return "Benefit removed."; });
}

export async function createTrackerAction(f: FormData) {
  await act(f, "/benefits#trackers", async (u) => {
    const unit = str(f, "rewardUnit");
    await createTracker(u.id, {
      userCardId: str(f, "userCardId"), kind: str(f, "kind") === "spend_threshold" ? "spend_threshold" : "welcome_bonus", title: text(f.get("title"), 120),
      rewardAmount: int(f.get("rewardAmount"), "Reward amount", 0, 10_000_000) ?? 0, rewardUnit: (["points", "miles", "cash"] as const).find((x) => x === unit) ?? "points",
      spendRequiredCents: dollarsToCents(f.get("spendRequired"), "Required spend", { required: true })!, manualSpentCents: dollarsToCents(f.get("manualSpent"), "Spent so far") ?? 0,
      startOn: isoDate(f.get("startOn"), "Start date", true)!, deadline: isoDate(f.get("deadline"), "Deadline", true)!,
    });
    return "Tracker created.";
  });
}

export async function updateTrackerAction(f: FormData) {
  await act(f, "/benefits#trackers", async (u) => {
    const status = str(f, "status");
    await updateTracker(u.id, str(f, "id"), status ? { status: (["in_progress", "earned", "missed"] as const).find((x) => x === status) ?? "in_progress" } : { manualSpentCents: dollarsToCents(f.get("manualSpent"), "Spent", { required: true })! });
    return "Tracker updated.";
  });
}

export async function deleteTrackerAction(f: FormData) {
  await act(f, "/benefits#trackers", async (u) => { await deleteTracker(u.id, str(f, "id")); return "Tracker deleted."; });
}

/* ----------------------------- connections ---------------------------- */

export async function connectAction(f: FormData) {
  await act(f, "/connections", async (u) => {
    if (!on(f, "consent")) throw new UserError("Confirm that you authorize this connection to continue.");
    const r = await connect(u.id, str(f, "providerId"), str(f, "institutionId"), f.getAll("scopes").map(String) as Scope[]);
    return { to: "/connections", msg: r.firstSync.ok ? `Connected. ${r.accountsAdded} card(s) added and synced.` : `Connected and ${r.accountsAdded} card(s) added, but the first sync failed: ${r.firstSync.error} ${r.firstSync.retryable ? "It will be retried automatically." : ""}` };
  });
}

export async function syncAction(f: FormData) {
  await act(f, "/connections", async (u) => {
    const r = await syncNow(u.id, str(f, "id"));
    if (!r.ok) throw new UserError(`Sync failed: ${r.error} Your cards still show the last successful sync.`);
    return `Synced. ${r.stats.transactionsAdded} new transaction(s), ${r.stats.offersAdded} new offer(s).`;
  });
}

/** Syncs every active bank connection, one after another. */
export async function activateRotatingAction(f: FormData) {
  await act(f, "/benefits", async (u) => {
    await confirmActivation(u.id, str(f, "id"), str(f, "rule"), str(f, "quarter"));
    return "Activation recorded. The 5% categories now count in recommendations for that quarter.";
  });
}

export async function syncAllAction(f: FormData) {
  await act(f, "/accounts", async (u) => {
    const conns = (await listConnections(u.id)).filter((c) => c.status === "active");
    if (!conns.length) throw new UserError("No connected banks to sync.");
    let added = 0;
    const failed: string[] = [];
    for (const c of conns) {
      const r = await syncNow(u.id, c.id).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "error" }));
      if (r.ok) added += r.stats.transactionsAdded; else failed.push(c.institutionName);
    }
    if (failed.length === conns.length) throw new UserError(`Sync failed for ${failed.join(", ")}. Your cards still show the last successful sync.`);
    return `Synced ${conns.length - failed.length} of ${conns.length} bank${conns.length === 1 ? "" : "s"}. ${added} new transaction(s).${failed.length ? ` Failed: ${failed.join(", ")}.` : ""}`;
  });
}

export async function reconnectAction(f: FormData) {
  await act(f, "/connections", async (u) => {
    const r = await reconnect(u.id, str(f, "id"));
    if (!r.ok) throw new UserError(`Reconnected, but the sync failed: ${r.error}`);
    return "Reconnected and synced.";
  });
}

export async function revokeAction(f: FormData) {
  await act(f, "/connections", async (u) => {
    const del = on(f, "deleteData");
    await revokeConnection(u.id, str(f, "id"), del);
    return del ? "Access revoked. Synced transactions and offers were deleted; the cards remain as manual cards." : "Access revoked. Cards and their last synced values remain, now as manual entries.";
  });
}

/* ---------------------------- notifications --------------------------- */

export async function markReadAction(f: FormData) {
  await act(f, "/notifications", async (u) => { await markRead(u.id, str(f, "id") || "all"); return "Marked as read."; });
}

export async function scanNowAction(f: FormData) {
  await act(f, "/notifications", async (u) => { const n = await scanReminders(u.id); return n ? `${n} new reminder(s).` : "You are up to date. No new reminders."; });
}

/* ------------------------------ settings ------------------------------ */

export async function preferenceAction(f: FormData) {
  await act(f, "/settings", async (u) => {
    const mode = str(f, "mode");
    await updateSettings(u.id, { preference: { mode: (["max_value", "cash", "travel", "program"] as const).find((m) => m === mode) ?? "max_value", programId: str(f, "programId") || null, boostPct: num(f.get("boostPct"), "Preference strength", 0, 50) ?? 10 } }, "preference");
    return "Reward preference saved.";
  });
}

export async function valuationsAction(f: FormData) {
  await act(f, "/settings#valuations", async (u) => {
    const valuations: Record<string, number> = {};
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("cpp:") || !String(v).trim()) continue;
      valuations[k.slice(4)] = num(v, "Valuation", 0, 10)!;
    }
    await updateSettings(u.id, { valuations }, "valuations");
    return "Point valuations saved. Recommendations and analytics now use them.";
  });
}

export async function notificationPrefsAction(f: FormData) {
  await act(f, "/settings#notifications", async (u) => {
    const freq = str(f, "frequency");
    await updateSettings(u.id, { notifications: {
      inApp: on(f, "inApp"), email: on(f, "email"), frequency: (["instant", "daily", "weekly"] as const).find((x) => x === freq) ?? "daily",
      categories: { offers: on(f, "cat:offers"), benefits: on(f, "cat:benefits"), bonuses: on(f, "cat:bonuses"), payments: on(f, "cat:payments"), integrations: on(f, "cat:integrations"), catalog: on(f, "cat:catalog") },
      offerLeadDays: int(f.get("offerLeadDays"), "Offer reminder", 0, 60) ?? 7, benefitLeadDays: int(f.get("benefitLeadDays"), "Benefit reminder", 0, 90) ?? 10,
      bonusLeadDays: int(f.get("bonusLeadDays"), "Bonus reminder", 0, 120) ?? 21, paymentLeadDays: int(f.get("paymentLeadDays"), "Payment reminder", 0, 30) ?? 5,
    } }, "notifications");
    return "Notification preferences saved.";
  });
}

export async function spendingProfileAction(f: FormData) {
  await act(f, "/discover", async (u) => {
    if (str(f, "mode") === "infer") {
      const inferred = await inferSpendingProfile(u.id);
      if (!Object.keys(inferred).length) throw new UserError("No transactions in the last 90 days to estimate from. Enter your monthly spending instead.");
      await updateSettings(u.id, { spendingProfile: inferred }, "spending_profile");
      return "Spending profile estimated from your last 90 days of transactions.";
    }
    const profile: Record<string, number> = {};
    for (const c of CATEGORIES) { const v = num(f.get(`spend:${c.id}`), c.label, 0, 1_000_000); if (v) profile[c.id] = v; }
    await updateSettings(u.id, { spendingProfile: profile }, "spending_profile");
    return "Spending profile saved.";
  });
}

export async function passwordAction(f: FormData) {
  const user = await requireUser();
  let dest: string;
  try {
    await changePassword(user.id, str(f, "current"), str(f, "next"));
    await clearSessionCookie();
    dest = withParam("/login", "ok", "Password changed. Sign in again on this device.");
  } catch (e) {
    dest = withParam("/settings#security", "err", safeMessage(e) ?? "Could not change the password.");
  }
  redirect(dest);
}

export async function signOutAllAction() {
  const user = await requireUser();
  await revokeAllSessions(user.id);
  await clearSessionCookie();
  redirect(withParam("/login", "ok", "Signed out on all devices."));
}

export async function deleteAccountAction(f: FormData) {
  const user = await requireUser();
  let dest: string;
  try {
    if (str(f, "confirm").trim().toUpperCase() !== "DELETE") throw new UserError('Type DELETE to confirm.');
    await deleteAccount(user.id, str(f, "password"), revokeAllConnections);
    await clearSessionCookie();
    dest = withParam("/login", "ok", "Your account and data have been permanently deleted.");
  } catch (e) {
    const msg = safeMessage(e);
    if (!msg) console.error("[account] delete failed", e);
    dest = withParam("/settings#danger", "err", msg ?? "Could not delete the account. Nothing was changed.");
  }
  redirect(dest);
}

/* -------------------------------- admin ------------------------------- */

async function adminAct(f: FormData, fallback: string, fn: (adminId: string) => Promise<string>) {
  const admin = await requireAdmin();
  await act(f, fallback, async () => fn(admin.id));
}

export async function importAction(f: FormData) {
  await adminAct(f, "/admin", async (adminId) => {
    try {
      const r = await runImport(str(f, "sourceId"), adminId);
      return `Import finished: ${r.queued} change(s) queued for review, ${r.unchanged} unchanged, ${r.skipped} already pending, ${r.warnings.length} warning(s). Nothing is published until you approve it.`;
    } catch (e) {
      if (e instanceof CatalogSourceDisabledError) throw new UserError(e.message);
      throw e;
    }
  });
}

export async function reviewAction(f: FormData) {
  await adminAct(f, "/admin", async (adminId) => {
    const decision = str(f, "decision") === "approve" ? "approve" : "reject";
    const r = await reviewChangeRequest(str(f, "id"), adminId, decision, text(f.get("note"), 500));
    return decision === "approve" ? (r.version ? `Approved and published as version ${r.version}.` : "Marked as resolved.") : "Rejected. The catalog is unchanged.";
  });
}

const VERIFS: Verification[] = ["verified", "community", "unverified", "flagged", "expired"];
const verif = (v: string): Verification => VERIFS.find((x) => x === v) ?? "unverified";

export async function editCardAction(f: FormData) {
  const cardId = str(f, "cardId");
  await adminAct(f, `/admin/cards/${cardId}`, async (adminId) => {
    const rules: Record<string, { multiplier: number; verification: Verification }> = {};
    const benefits: Record<string, { amountCents: number | null; verification: Verification }> = {};
    for (const k of f.getAll("ruleKey").map(String)) rules[k] = { multiplier: num(f.get(`rule:${k}:multiplier`), "Multiplier", 0, 50) ?? 0, verification: verif(str(f, `rule:${k}:verification`)) };
    for (const k of f.getAll("benefitKey").map(String)) benefits[k] = { amountCents: dollarsToCents(f.get(`benefit:${k}:amount`), "Benefit amount"), verification: verif(str(f, `benefit:${k}:verification`)) };
    const status = str(f, "status");
    const version = await editAndPublish(cardId, {
      annualFeeCents: dollarsToCents(f.get("annualFee"), "Annual fee", { required: true })!, status: (["active", "discontinued", "invite_only"] as const).find((x) => x === status) ?? "active",
      verification: verif(str(f, "verification")), lastReviewed: isoDate(f.get("lastReviewed"), "Last reviewed"), sourceUrl: text(f.get("sourceUrl"), 300) || null, rules, benefits, summary: text(f.get("summary"), 500),
    }, adminId);
    return `Published version ${version}.`;
  });
}

export async function runJobsAction(f: FormData) {
  await adminAct(f, "/admin/jobs", async () => {
    const r = str(f, "mode") === "tick" ? await tick() : { scheduled: 0, ...(await runDueJobs(handlers)) };
    return `Scheduled ${r.scheduled}, ran ${r.claimed}: ${r.succeeded} succeeded, ${r.retried} will retry, ${r.dead} failed permanently.`;
  });
}

export async function retryJobAction(f: FormData) {
  await adminAct(f, "/admin/jobs", async () => { await retryDeadJob(str(f, "id")); return "Job re-queued."; });
}

export async function hideDoNextAction(f: FormData) {
  await act(f, "/dashboard", async (u) => {
    await hideDoNext(u.id, str(f, "key"));
    return "Hidden. It comes back only if something new happens.";
  });
}
