// Stackwell Offer Sync: content script. READ-ONLY. It never clicks, types, or submits anything on the bank's page.
// It finds offer tiles on the issuer's offers page and sends only each tile's visible text (merchant, reward
// wording, expiry, added or not) plus the card's last 4 digits. No page HTML, balances, or account numbers.
(() => {
  const R = globalThis.StackwellReader;
  if (!R || !R.issuer) return;
  const ISSUER = R.issuer, collect = R.collect, last4 = R.last4;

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
