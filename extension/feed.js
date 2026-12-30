// Stackwell offer feed reader: finds card offers inside the JSON that a bank's own offers page downloads.
// Used by the iPhone app's in-app browser. Only offer fields are extracted; nothing else from the data is kept.
(() => {
  const REWARD = /(\d+(?:\.\d+)?\s*%\s*(?:cash\s*)?(?:back|off))|(\$\s?\d[\d,]*(?:\.\d{2})?\s*(?:cash\s*)?(?:back|off|statement credit))|(earn\s+\+?[\d,.]+x?\s*(?:additional\s+|bonus\s+|extra\s+)?(?:membership rewards®?\s*|thankyou®?\s*)?(?:points?|pts|miles))/i;
  const NAME_KEYS = ["name", "merchantName", "merchant_name", "title", "offerTitle", "brandName", "merchant"];
  const TEXT_KEYS = ["shortDescription", "short_description", "description", "offerDescription", "title", "subtitle", "headline", "terms", "longDescription", "valueDescription", "rewardDescription"];
  const EXPIRY_KEYS = ["expiryDate", "expirationDate", "expiry_date", "endDate", "end_date", "offerExpiryDate", "expiresOn", "expires", "redemptionEndDate"];
  const STATUS_KEYS = ["status", "offerStatus", "enrollmentStatus", "state", "offerState", "statusCode"];
  const ADDED_BOOL = ["enrolled", "isEnrolled", "added", "isAdded", "activated", "isActivated", "saved", "isSaved"];
  const ID_KEYS = ["id", "offerId", "offer_id", "offerID", "uuid", "offerKey"];

  const str = (v) => (typeof v === "string" ? v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : typeof v === "object" && v && typeof v.name === "string" ? v.name : "");
  function fmtDate(v) {
    if (typeof v === "number") v = new Date(v > 1e12 ? v : v * 1000).toISOString();
    if (typeof v !== "string") return "";
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}/${m[3]}/${m[1]}` : v;
  }
  function asOffer(o) {
    const name = NAME_KEYS.map((k) => str(o[k])).find((x) => x && x.length <= 80) || "";
    const texts = [...new Set(TEXT_KEYS.map((k) => str(o[k])).filter(Boolean))];
    const text = texts.join(" ");
    if (!name || !REWARD.test(text)) return null;
    const expiry = EXPIRY_KEYS.map((k) => fmtDate(o[k])).find(Boolean);
    const status = STATUS_KEYS.map((k) => str(o[k])).join(" ");
    const added = ADDED_BOOL.some((k) => o[k] === true) || /\b(enrolled|added|activated|saved|redeemable)\b/i.test(status) && !/\b(eligible|available|not.?enrolled)\b/i.test(status);
    const id = ID_KEYS.map((k) => (typeof o[k] === "string" || typeof o[k] === "number" ? String(o[k]) : "")).find(Boolean) || null;
    return { merchant: name, text: `${name} ${text}${expiry ? ` Expires ${expiry}` : ""}`.slice(0, 600), added, externalId: id };
  }
  function extract(data) {
    const out = new Map();
    const walk = (v, depth) => {
      if (depth > 8 || v == null || typeof v !== "object") return;
      if (Array.isArray(v)) { v.forEach((x) => walk(x, depth + 1)); return; }
      const offer = asOffer(v);
      if (offer) out.set(offer.externalId || `${offer.merchant}|${offer.text}`, offer);
      Object.values(v).forEach((x) => { if (x && typeof x === "object") walk(x, depth + 1); });
    };
    walk(data, 0);
    return [...out.values()];
  }
  globalThis.StackwellFeed = { extract };
})();
