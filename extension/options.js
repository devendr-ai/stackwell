const $ = (id) => document.getElementById(id);
chrome.storage.local.get(["baseUrl", "token", "autoSync"]).then((v) => {
  $("base").value = v.baseUrl || "https://stackwell-delta.vercel.app";
  $("token").value = v.token || "";
  $("auto").checked = v.autoSync !== false;
});
$("save").addEventListener("click", async () => {
  const baseUrl = $("base").value, token = $("token").value.trim();
  await chrome.storage.local.set({ baseUrl, token, autoSync: $("auto").checked });
  $("status").textContent = "Testing…";
  try {
    const res = await fetch(`${baseUrl}/api/extension/ping`, { headers: { Authorization: `Bearer ${token}` } });
    $("status").textContent = res.ok ? "Connected. Open an offers page at your bank to sync." : "Token not recognized. Create a new one in Stackwell → Settings.";
  } catch {
    $("status").textContent = "Could not reach Stackwell.";
  }
});
