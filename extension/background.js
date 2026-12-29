// Stackwell Offer Sync: background worker. Sends offers to Stackwell with the user's extension token.
// The token never leaves this extension except in the Authorization header to the Stackwell address chosen in settings.
const DEFAULTS = { baseUrl: "https://stackwell-delta.vercel.app", token: "", autoSync: true };

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "sync") return false;
  (async () => {
    const { baseUrl, token, autoSync } = { ...DEFAULTS, ...(await chrome.storage.local.get(["baseUrl", "token", "autoSync"])) };
    if (!token) return reply({ status: 0, body: { error: "setup" } });
    if (!autoSync && !msg.manual) return reply({ status: 0, body: { error: "paused" } });
    try {
      const res = await fetch(`${baseUrl}/api/extension/offers`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(msg.payload) });
      const body = await res.json().catch(() => ({ error: "Unexpected response" }));
      if (res.ok) await chrome.storage.local.set({ [`last:${msg.payload.issuer}`]: { at: Date.now(), card: body.card?.name, total: body.total } });
      reply({ status: res.status, body });
    } catch {
      reply({ status: 0, body: { error: "Could not reach Stackwell." } });
    }
  })();
  return true; // async reply
});
