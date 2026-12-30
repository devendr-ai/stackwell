// Stackwell offer reader: shared by the Chrome extension and the iPhone app. READ-ONLY.
// Finds offer tiles on a card issuer's offers page and returns each tile's visible text, whether it shows as
// added, and the card's last 4 digits. It never clicks, types, or submits anything.
(() => {
  const host = location.hostname;
  const ISSUER = host.endsWith("americanexpress.com") ? "amex" : host.endsWith("chase.com") ? "chase" : host.endsWith("citi.com") ? "citi"
    : host.endsWith("capitalone.com") || host.endsWith("capitaloneoffers.com") ? "capital_one" : host.endsWith("bankofamerica.com") ? "bank_of_america"
    : host.endsWith("wellsfargo.com") ? "wells_fargo" : host.endsWith("usbank.com") ? "us_bank" : null;
  const REWARD = /(\d+(?:\.\d+)?\s*%\s*(?:cash\s*)?(?:back|off))|(\$\s?\d[\d,]*(?:\.\d{2})?\s*(?:cash\s*)?(?:back|off|statement credit))|(earn\s+\+?[\d,.]+x?\s*(?:additional\s+|bonus\s+|extra\s+)?(?:membership rewards®?\s*|thankyou®?\s*)?(?:points?|pts|miles))/i;
  const ADDED = /\b(added to card|added|enrolled|activated|saved to card|remove offer)\b/i;
  const ADD_BUTTON = /\b(add to card|add offer|enroll|activate|save offer|add)\b/i;
  const EXPIRY = /\b(expires?|exp\.?|days? left|ends|valid (?:through|thru|until))\b/i;
  const NOISE = /^(new|online|in-store|online only|in-store only|limited time|ending soon|terms apply|see details|details|view details|add to card|added to card|added|enroll|activate|\+|✓)$/i;
  const CARD_NUMBER = /\b(?:\d[ -]?){13,19}\b/;

  const text = (el) => (el.innerText || "").trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 16; };
  const labels = (el) => [...el.querySelectorAll("button,[role=button],[aria-label]")].map((b) => `${b.getAttribute("aria-label") || ""} ${b.getAttribute("aria-pressed") === "true" ? "added" : ""} ${text(b)}`).join(" ");

  function findTiles() {
    const leaves = [];
    for (const el of document.body.querySelectorAll("div,li,article,section,a,span,p,h2,h3,h4,button")) {
      const t = text(el);
      if (!t || t.length > 300 || !REWARD.test(t)) continue;
      if ([...el.children].some((c) => REWARD.test(text(c)))) continue; // keep the deepest match
      if (visible(el)) leaves.push(el);
    }
    const tiles = new Set();
    for (const leaf of leaves) {
      let node = leaf, best = null;
      for (let i = 0; i < 8 && node.parentElement; i++) {
        node = node.parentElement;
        const t = text(node);
        if (t.length > 700) break;
        if (leaves.filter((l) => node.contains(l)).length > 1) break; // would swallow a second offer
        best = node;
        if (EXPIRY.test(t) && t.split("\n").filter(Boolean).length >= 2) break;
      }
      if (best) tiles.add(best);
    }
    const list = [...tiles].filter((t) => ![...tiles].some((o) => o !== t && o.contains(t)));
    // A real offer tile shows an expiry or an add / added control; card upgrade banners do not.
    return list.filter((t) => { const all = `${text(t)} ${labels(t)}`; return EXPIRY.test(all) || ADDED.test(all) || ADD_BUTTON.test(all); });
  }

  function merchantOf(tile) {
    const alt = [...tile.querySelectorAll("img[alt]")].map((i) => i.alt.replace(/\blogo\b/i, "").trim()).find((a) => a.length >= 2 && a.length <= 60);
    if (alt) return alt;
    return text(tile).split("\n").map((l) => l.trim()).find((l) => l.length >= 2 && l.length <= 60 && !REWARD.test(l) && !EXPIRY.test(l) && !NOISE.test(l)) || "";
  }

  function addedOf(tile) {
    const all = `${text(tile)} ${labels(tile)}`;
    return ADDED.test(all.replace(/add to card|add offer/gi, ""));
  }

  function last4() {
    const head = (document.body.innerText || "").slice(0, 6000);
    // "ending in 1005", "•••• 1005", "•72003" (Amex shows 5 digits: the card's last 4 are the final four)
    const m = head.match(/(?:ending in|ending|card ending|account ending|acct ending)\s*[:#]?\s*(\d{4,5})\b/i) || head.match(/(?:•+|\*{2,}|\.{3}|…|·)\s?(\d{4,5})\b/) || head.match(/\(\s*-?\s*(\d{4,5})\s*\)/);
    return m ? m[1].slice(-4) : null;
  }

  function collect() {
    return findTiles().map((tile) => {
      const idEl = tile.closest("[data-offer-id],[data-offerid]") || tile.querySelector("[data-offer-id],[data-offerid]");
      return { merchant: merchantOf(tile), text: text(tile).replace(/\s+/g, " ").slice(0, 600), added: addedOf(tile), externalId: idEl ? idEl.getAttribute("data-offer-id") || idEl.getAttribute("data-offerid") : null };
    }).filter((t) => t.merchant && !CARD_NUMBER.test(t.text));
  }

  globalThis.StackwellReader = { issuer: ISSUER, collect, last4 };
})();
