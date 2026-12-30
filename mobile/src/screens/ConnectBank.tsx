import { useCallback, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { api, ApiError } from "../api";
import { READER_JS } from "../reader.generated";
import { C } from "../theme";
import { s } from "../ui";

interface Tile { merchant: string; text: string; added: boolean; externalId: string | null }
type Msg = { type: "offers"; issuer: string | null; last4: string | null; tiles: Tile[]; url: string } | { type: "error"; message: string };

/**
 * The bank's own website, inside the app. You sign in to the bank here (iPhone password autofill works); the app
 * never reads or stores the password. On the offers page, the shared Stackwell reader reads the offer tiles and the
 * app sends them to your Stackwell account. Read-only: nothing on the bank's site is clicked or changed.
 */
const BRIDGE = `(function(){
${READER_JS}
var post=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var send=function(){try{var R=globalThis.StackwellReader;if(!R||!R.issuer)return;post({type:"offers",issuer:R.issuer,last4:R.last4(),tiles:R.collect(),url:location.href});}catch(e){post({type:"error",message:String(e)});}};
var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(send,2000);}).observe(document.documentElement,{childList:true,subtree:true});
setTimeout(send,1500);window.__stackwellSend=send;
})();true;`;

export function ConnectBank({ bank, onClose }: { bank: { issuer: string; name: string; offersUrl: string } | null; onClose: (synced: boolean) => void }) {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const [status, setStatus] = useState("Sign in to your bank, then open your card's Offers page.");
  const [found, setFound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState(false);
  const last = useRef({ sig: "", at: 0, cardId: null as string | null });

  const send = useCallback(async (m: Extract<Msg, { type: "offers" }>, manual = false) => {
    const sig = m.tiles.map((t) => `${t.merchant}|${t.added}`).join(";");
    if (!manual && (sig === last.current.sig || Date.now() - last.current.at < 8000)) return;
    last.current.sig = sig; last.current.at = Date.now();
    setBusy(true); setStatus(`Sending ${m.tiles.length} offers…`);
    try {
      const r = await api<{ total: number; added: number; skipped: number; card: { name: string; last4: string | null } }>("/api/extension/offers", { method: "POST", body: JSON.stringify({ issuer: m.issuer, last4: m.last4, userCardId: last.current.cardId, tiles: m.tiles }) });
      setSynced(true);
      setStatus(`✓ ${r.total} offers synced to ${r.card.name}${r.card.last4 ? ` ••${r.card.last4}` : ""} (${r.added} new). Switch cards on the bank's page to sync another.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && Array.isArray(e.body.candidates)) {
        const cands = e.body.candidates as { id: string; name: string; last4: string | null }[];
        Alert.alert("Which card is this?", "Pick the card whose offers are on screen.", [
          ...cands.map((c) => ({ text: `${c.name}${c.last4 ? ` ••${c.last4}` : ""}`, onPress: () => { last.current.cardId = c.id; void send(m, true); } })),
          { text: "Cancel", style: "cancel" as const },
        ]);
        setStatus("Choose the card these offers belong to.");
      } else setStatus(e instanceof Error ? e.message : "Could not sync. Try again.");
    } finally { setBusy(false); }
  }, []);

  const onMessage = (e: WebViewMessageEvent) => {
    let m: Msg;
    try { m = JSON.parse(e.nativeEvent.data) as Msg; } catch { return; }
    if (m.type !== "offers") return;
    setFound(m.tiles.length);
    if (m.tiles.length > 0) void send(m);
    else if (!synced) setStatus("No offers on this page yet. Open your card's Offers page.");
  };

  if (!bank) return null;
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => onClose(synced)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top", "bottom"]}>
        <View style={[s.row, { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }]}>
          <Pressable onPress={() => onClose(synced)} accessibilityLabel="Close"><Text style={{ fontSize: 16, fontWeight: "700", color: C.accentDark }}>Done</Text></Pressable>
          <Text style={{ flex: 1, textAlign: "center", fontWeight: "700", color: C.ink }}>{bank.name}</Text>
          <Pressable onPress={() => web.current?.injectJavaScript("window.__stackwellSend && window.__stackwellSend(); true;")} accessibilityLabel="Read offers on this page"><Text style={{ fontSize: 16, fontWeight: "700", color: C.accentDark }}>Sync</Text></Pressable>
        </View>
        <WebView
          ref={web}
          source={{ uri: bank.offersUrl }}
          injectedJavaScript={BRIDGE}
          injectedJavaScriptForMainFrameOnly
          onMessage={onMessage}
          onNavigationStateChange={(n) => { if (!n.loading) web.current?.injectJavaScript(BRIDGE); }}
          sharedCookiesEnabled
          autoManageStatusBarEnabled={false}
          setSupportMultipleWindows={false}
          style={{ flex: 1 }}
        />
        <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, flexDirection: "row", alignItems: "center", gap: 10 }}>
          {busy ? <ActivityIndicator color={C.accent} /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: synced ? C.good : C.accent }} />}
          <Text style={[s.muted, { flex: 1, color: C.ink }]}>{status}{found && !busy && !synced ? ` (${found} found)` : ""}</Text>
        </View>
        <Text style={[s.muted, { textAlign: "center", fontSize: 11, paddingBottom: 6 }]}>Stackwell never sees or stores your bank password. It only reads the offers shown.</Text>
      </SafeAreaView>
    </Modal>
  );
}
