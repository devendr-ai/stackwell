// Stackwell Offer Sync: content script. READ-ONLY. It never clicks, types, or submits anything on the bank's page.
// It finds offer tiles on the issuer's offers page and sends only each tile's visible text (merchant, reward
// wording, expiry, added or not) plus the card's last 4 digits. No page HTML, balances, or account numbers.
(() => {
  const host = location.hostname;
  const ISSUER = host.endsWith("americanexpress.com") ? "amex" : host.endsWith("chase.com") ? "chase" : host.endsWith("citi.com") ? "citi" : host.endsWith("capitalone.com") || host.endsWith("capitaloneoffers.com") ? "capital_one" : null;
  if (!ISSUER) return;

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
    const m = head.match(/(?:ending in|ending|card ending|account ending|acct ending)\s*[:#]?\s*(\d{4})\b/i) || head.match(/(?:•{2,}|\*{2,}|\.{3}|…)\s?(\d{4})\b/) || head.match(/\(\s*-?\s*(\d{4})\s*\)/);
    return m ? m[1] : null;
  }

  function collect() {
    return findTiles().map((tile) => {
      const idEl = tile.closest("[data-offer-id],[data-offerid]") || tile.querySelector("[data-offer-id],[data-offerid]");
      return { merchant: merchantOf(tile), text: text(tile).replace(/\s+/g, " ").slice(0, 600), added: addedOf(tile), externalId: idEl ? idEl.getAttribute("data-offer-id") || idEl.getAttribute("data-offerid") : null };
    }).filter((t) => t.merchant && !CARD_NUMBER.test(t.text));
  }

  /* ---------- small status pill (inside a shadow root so the bank's styles don't apply) ---------- */
  let pill, pillText, pillBody;
  function ensurePill() {
    if (pill) return;
    const hostEl = document.createElement("div");
    hostEl.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const root = hostEl.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>
      .p{font:13px/1.4 -apple-system,system-ui,sans-serif;background:#fff;color:#2b1a13;border:1px solid #f0dfd3;border-radius:14px;box-shadow:0 10px 30px -10px rgba(60,20,5,.4);padding:10px 12px;max-width:300px}
      .h{display:flex;align-items:center;gap:8px;font-weight:600}.d{width:10px;height:10px;border-radius:50%;background:#e8532f;flex:none}
      .x{margin-left:auto;border:0;background:none;color:#76615a;cursor:pointer;font-size:15px}.b{margin-top:6px;color:#76615a}
      select,button.s{font:inherit;margin-top:6px;border-radius:8px;border:1px solid #f0dfd3;padding:4px 6px}button.s{background:#e8532f;color:#fff;border:0;cursor:pointer;margin-left:4px}
    </style><div class="p" role="status"><div class="h"><span class="d"></span><span class="t">Stackwell</span><button class="x" aria-label="Hide">×</button></div><div class="b"></div></div>`;
    pillText = root.querySelector(".t");
    pillBody = root.querySelector(".b");
    root.querySelector(".x").addEventListener("click", () => { hostEl.remove(); pill = null; hidden = true; });
    document.documentElement.appendChild(hostEl);
    pill = hostEl;
  }
  function show(title, body) { if (hidden) return; ensurePill(); pillText.textContent = title; pillBody.textContent = body || ""; }

  let hidden = false, lastSig = "", lastSent = 0, timer = null, chosenCard = null;

  async function send(manual = false) {
    const tiles = collect();
    if (tiles.length === 0) return;
    const sig = tiles.map((t) => `${t.merchant}|${t.added}`).join(";");
    if (!manual && sig === lastSig) return;
    if (!manual && Date.now() - lastSent < 10000) { schedule(); return; }
    lastSig = sig; lastSent = Date.now();
    const l4 = last4();
    const key = `cardFor:${ISSUER}:${l4 || "none"}`;
    if (!chosenCard) chosenCard = (await chrome.storage.local.get(key))[key] || null;
    show("Stackwell", `Sending ${tiles.length} offers…`);
    chrome.runtime.sendMessage({ type: "sync", manual, payload: { issuer: ISSUER, last4: l4, userCardId: chosenCard, tiles } }, (res) => {
      if (!res) return;
      const { status, body } = res;
      if (body?.error === "setup") return show("Stackwell: finish setup", "Open the extension's settings and paste your token from Stackwell → Settings.");
      if (body?.error === "paused") return;
      if (status === 200) return show(`Stackwell: ${body.total} offers synced`, `${body.card.name}${body.card.last4 ? ` ••${body.card.last4}` : ""} · ${body.added} new${body.skipped ? ` · ${body.skipped} unreadable` : ""}`);
      if (status === 409 && body.candidates) return askCard(body.candidates, key);
      show("Stackwell: not synced", body?.error || "Something went wrong.");
    });
  }

  function askCard(candidates, key) {
    show("Stackwell: which card is this?", "");
    const sel = document.createElement("select");
    for (const c of candidates) { const o = document.createElement("option"); o.value = c.id; o.textContent = `${c.name}${c.last4 ? ` ••${c.last4}` : ""}`; sel.appendChild(o); }
    const btn = document.createElement("button");
    btn.className = "s"; btn.textContent = "Send";
    btn.addEventListener("click", async () => { chosenCard = sel.value; await chrome.storage.local.set({ [key]: chosenCard }); send(true); });
    pillBody.append(sel, btn);
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(() => send(false), 2500); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener("hashchange", () => { lastSig = ""; chosenCard = null; schedule(); });
  schedule();
})();
