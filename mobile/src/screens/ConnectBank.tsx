import { useCallback, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { api, ApiError } from "../api";
import { FEED_JS, READER_JS } from "../reader.generated";
import { C } from "../theme";
import { s } from "../ui";

export interface BankTarget { issuer: string; name: string; offersUrl: string; host: string; hint?: string; pages?: { url: string; label: string }[] }
interface Tile { merchant: string; text: string; added: boolean; externalId: string | null }
type Msg = { type: "offers"; issuer: string | null; last4: string | null; tiles: Tile[]; url: string; final: boolean } | { type: "feed"; last4: string | null; tiles: Tile[]; url: string } | { type: "error"; message: string };

/**
 * The bank's own website, inside the app. You sign in to the bank here (iPhone password autofill works); the app
 * never reads or stores the password. Then the app opens each offers list, scrolls it so every offer loads, and
 * the shared Stackwell reader reads the offer tiles. Read-only: nothing on the bank's site is clicked or changed.
 */
const BRIDGE = `(function(){
if (window.__stackwellReady) { true; return; }
window.__stackwellReady = true;
${READER_JS}
var post=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var read=function(final){try{var R=globalThis.StackwellReader;if(!R||!R.issuer)return;post({type:"offers",issuer:R.issuer,last4:R.last4(),tiles:R.collect(),url:location.href,final:final});}catch(e){post({type:"error",message:String(e)});}};
var scrollAll=function(done){var last=0,same=0,n=0;var step=function(){window.scrollTo(0,document.body.scrollHeight);var h=document.body.scrollHeight;if(h===last){same++;}else{same=0;last=h;}n++;if(same>=3||n>=45){window.scrollTo(0,0);setTimeout(done,600);}else{setTimeout(step,700);}};step();};
var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(function(){read(false);},2000);}).observe(document.documentElement,{childList:true,subtree:true});
setTimeout(function(){read(false);},1500);
window.__stackwellScan=function(){scrollAll(function(){read(true);});};
})();true;`;

/**
 * Runs before the bank's page code. When the page downloads its offer data, keep a copy, pull out only the
 * offers (feed.js), and pass them to the app. This is how all offers arrive at once, with no scrolling.
 * Responses are grouped per 1.5 s burst, so switching cards on the bank's page gives a separate batch.
 */
const CAPTURE = `(function(){
if (window.__swCap) { true; return; }
window.__swCap = true;
${FEED_JS}
var acc={},t,re=/offer|deal|merchant|cashback|benefit/i;
var post=function(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var flush=function(){var tiles=Object.keys(acc).map(function(k){return acc[k];});acc={};var R=globalThis.StackwellReader;post({type:"feed",tiles:tiles,last4:R&&R.last4?R.last4():null,url:location.href});};
var take=function(d){try{var tiles=globalThis.StackwellFeed.extract(d);if(!tiles.length)return;tiles.forEach(function(x){acc[x.externalId||x.merchant+"|"+x.text]=x;});clearTimeout(t);t=setTimeout(flush,1500);}catch(e){}};
var of=window.fetch;if(of){window.fetch=function(i){var u=typeof i==="string"?i:(i&&i.url)||"";var p=of.apply(this,arguments);if(re.test(u)){p.then(function(r){r.clone().json().then(take).catch(function(){});}).catch(function(){});}return p;};}
var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){this.__swu=u;return xo.apply(this,arguments);};
var xs=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.send=function(){var x=this;if(re.test(String(x.__swu||""))){x.addEventListener("load",function(){try{take(x.responseType==="json"?x.response:JSON.parse(x.responseText));}catch(e){}});}return xs.apply(this,arguments);};
})();true;`;

const SIGN_IN = /log-?in|log-?on|sign-?in|signon|auth|verify|challenge|otp|mfa/i;

export function ConnectBank({ bank, onClose }: { bank: BankTarget | null; onClose: (synced: boolean) => void }) {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [status, setStatus] = useState(bank?.hint ?? "Sign in to your bank, then open your card's offers.");
  const [found, setFound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState(false);
  const step = useRef(-1); // -1 while signing in, then index into bank.pages
  const scanned = useRef<string | null>(null);
  const results = useRef<string[]>([]);
  const cardId = useRef<string | null>(null);
  const lastAuto = useRef({ sig: "", at: 0 });
  const feedSeen = useRef(false);
  const lastFeed = useRef("");
  const lastLast4 = useRef<string | null>(null);

  const pages = bank?.pages;
  const onOffersPage = (url: string) => !!pages?.some((p) => url.startsWith(p.url));

  const scan = () => { setBusy(true); setStatus("Loading every offer on this page…"); web.current?.injectJavaScript("window.__stackwellScan && window.__stackwellScan(); true;"); };

  const goTo = (i: number) => {
    if (!pages || i >= pages.length || feedSeen.current) return;
    step.current = i;
    scanned.current = null;
    setStatus(`Opening ${pages[i].label}…`);
    setUri(`${pages[i].url}${pages[i].url.includes("?") ? "&" : "?"}sw=${Date.now()}`);
  };

  const send = useCallback(async (m: Extract<Msg, { type: "offers" | "feed" }>) => {
    setBusy(true);
    setStatus(`Sending ${m.tiles.length} offers…`);
    try {
      const isFeed = m.type === "feed";
      const r = await api<{ total: number; added: number; card: { name: string; last4: string | null } }>("/api/extension/offers", { method: "POST", body: JSON.stringify({ issuer: bank?.issuer, last4: m.last4, userCardId: cardId.current, tiles: m.tiles }) });
      setSynced(true);
      if (isFeed) {
        const added = m.tiles.filter((x) => x.added).length;
        setStatus(`✓ ${r.total} offers synced to ${r.card.name}${r.card.last4 ? ` ••${r.card.last4}` : ""}: ${added} added, ${m.tiles.length - added} available. To sync another card, switch cards on the bank's page.`);
        setBusy(false);
        return;
      }
      const label = pages && step.current >= 0 ? pages[step.current].label : "this page";
      results.current.push(`${r.total} from ${label}`);
      const card = `${r.card.name}${r.card.last4 ? ` ••${r.card.last4}` : ""}`;
      if (pages && step.current >= 0 && step.current + 1 < pages.length) {
        setStatus(`✓ ${r.total} offers from ${label}. Next: ${pages[step.current + 1].label}…`);
        setTimeout(() => goTo(step.current + 1), 1200);
      } else {
        setStatus(`✓ Synced to ${card}: ${results.current.join(", ")}. To sync another card, switch cards on the bank's page and tap Sync.`);
        setBusy(false);
      }
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status === 409 && Array.isArray(e.body.candidates)) {
        const cands = e.body.candidates as { id: string; name: string; last4: string | null }[];
        Alert.alert("Which card is this?", "Pick the card whose offers are on screen.", [
          ...cands.map((c) => ({ text: `${c.name}${c.last4 ? ` ••${c.last4}` : ""}`, onPress: () => { cardId.current = c.id; void send(m); } })),
          { text: "Cancel", style: "cancel" as const },
        ]);
        setStatus("Choose the card these offers belong to.");
      } else setStatus(e instanceof Error ? e.message : "Could not sync. Try again.");
    }
  }, [pages]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMessage = (e: WebViewMessageEvent) => {
    let m: Msg;
    try { m = JSON.parse(e.nativeEvent.data) as Msg; } catch { return; }
    if (m.type === "feed") {
      // The bank's own offer data: every offer at once. Send each new batch (e.g. after switching cards).
      const sig = `${m.last4}|${m.tiles.length}|${m.tiles.slice(0, 5).map((x) => x.merchant).join(",")}`;
      if (!m.tiles.length || sig === lastFeed.current) return;
      if (m.last4 && m.last4 !== lastLast4.current) { lastLast4.current = m.last4; cardId.current = null; } // a different card: don't reuse the earlier pick
      lastFeed.current = sig; feedSeen.current = true; setFound(m.tiles.length);
      void send(m);
      return;
    }
    if (m.type !== "offers") return;
    if (feedSeen.current) return; // data already came from the feed; page reading is only the fallback
    setFound(m.tiles.length);
    if (m.final) {
      if (m.tiles.length) void send(m);
      else { setBusy(false); setStatus("No offers found on this page. If your offers are showing, tap Sync."); }
      return;
    }
    // Banks without a known offers address: read whatever offers page the user opens.
    if (!pages && m.tiles.length) {
      const sig = m.tiles.map((t) => `${t.merchant}|${t.added}`).join(";");
      if (sig !== lastAuto.current.sig && Date.now() - lastAuto.current.at > 8000) { lastAuto.current = { sig, at: Date.now() }; void send(m); }
    }
  };

  const onNav = (url: string, loading: boolean) => {
    if (loading || !bank) return;
    web.current?.injectJavaScript(BRIDGE);
    if (!pages) return;
    const onBank = url.includes(bank.host);
    if (onOffersPage(url)) {
      // Wait for the page's offer data; only if none arrives, fall back to scrolling and reading the page.
      if (scanned.current !== url) { scanned.current = url; setTimeout(() => { if (!feedSeen.current) scan(); }, 5000); }
    } else if (onBank && !SIGN_IN.test(url) && step.current === -1) {
      goTo(0); // signed in and landed elsewhere (account home): go to the offers
    }
  };

  if (!bank) return null;
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => onClose(synced)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top", "bottom"]}>
        <View style={[s.row, { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }]}>
          <Pressable onPress={() => onClose(synced)} accessibilityLabel="Close"><Text style={{ fontSize: 16, fontWeight: "700", color: C.accentDark }}>Done</Text></Pressable>
          <Text style={{ flex: 1, textAlign: "center", fontWeight: "700", color: C.ink }}>{bank.name}</Text>
          <Pressable onPress={() => { results.current = []; if (pages && !onOffersPage(scanned.current ?? "")) goTo(0); else scan(); }} accessibilityLabel="Sync offers"><Text style={{ fontSize: 16, fontWeight: "700", color: C.accentDark }}>Sync</Text></Pressable>
        </View>
        <WebView
          ref={web}
          source={{ uri: uri ?? bank.offersUrl }}
          injectedJavaScriptBeforeContentLoaded={CAPTURE}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          injectedJavaScript={BRIDGE}
          injectedJavaScriptForMainFrameOnly
          onMessage={onMessage}
          onNavigationStateChange={(n) => onNav(n.url, n.loading)}
          sharedCookiesEnabled
          setSupportMultipleWindows={false}
          style={{ flex: 1 }}
        />
        <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, flexDirection: "row", alignItems: "center", gap: 10 }}>
          {busy ? <ActivityIndicator color={C.accent} /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: synced ? C.good : C.accent }} />}
          <Text style={[s.muted, { flex: 1, color: C.ink }]}>{status}{found && !busy ? ` (${found} on screen)` : ""}</Text>
        </View>
        <Text style={[s.muted, { textAlign: "center", fontSize: 11, paddingBottom: 6 }]}>Stackwell never sees or stores your bank password. It only reads the offers shown.</Text>
      </SafeAreaView>
    </Modal>
  );
}
