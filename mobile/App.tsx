import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { getToken, setSignedOutHandler } from "./src/api";
import { signIn, signOut } from "./src/auth";
import { C, shadow } from "./src/theme";
import { Btn, s } from "./src/ui";
import { HomeScreen } from "./src/screens/HomeScreen";
import { BestScreen } from "./src/screens/BestScreen";
import { OffersScreen } from "./src/screens/OffersScreen";
import { WalletScreen } from "./src/screens/WalletScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";

type Tab = "home" | "best" | "offers" | "wallet" | "more";
const TABS: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap; title: string }[] = [
  { key: "home", label: "Home", icon: "home-outline", title: "Stackwell" },
  { key: "best", label: "Best card", icon: "sparkles-outline", title: "Best card" },
  { key: "offers", label: "Offers", icon: "pricetag-outline", title: "Offers" },
  { key: "wallet", label: "Wallet", icon: "wallet-outline", title: "Wallet" },
  { key: "more", label: "More", icon: "person-circle-outline", title: "Account" },
];

function SignIn({ onSignedIn }: { onSignedIn: (name: string) => void }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const r = await signIn(); if (r) onSignedIn(r.name); }
    catch (e) { Alert.alert("Sign-in failed", e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: "center" }}>
      <Image source={require("./assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 20, alignSelf: "center" }} accessibilityIgnoresInvertColors />
      <Text style={{ fontSize: 32, fontWeight: "800", color: C.ink, textAlign: "center", marginTop: 18 }}>Stackwell</Text>
      <Text style={{ fontSize: 16, color: C.muted, textAlign: "center", marginTop: 8, marginBottom: 32 }}>The right card for every purchase, your offers and credits, and what each card is really worth.</Text>
      <Btn title="Sign in" onPress={go} busy={busy} />
      <Text style={[s.muted, { textAlign: "center", marginTop: 14 }]}>Opens Stackwell in a secure sheet. Google sign-in works too.</Text>
    </SafeAreaView>
  );
}

function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: "absolute", left: 12, right: 12, bottom: Math.max(12, insets.bottom), flexDirection: "row", backgroundColor: "rgba(255,255,255,0.97)", borderRadius: 28, padding: 6, borderWidth: 1, borderColor: C.line, ...shadow }} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label} style={{ flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: 22, backgroundColor: on ? C.accentSoft : "transparent" }}>
            <Ionicons name={t.icon} size={22} color={on ? C.accentDark : C.muted} />
            <Text style={{ fontSize: 11, fontWeight: "700", color: on ? C.accentDark : C.muted, marginTop: 2 }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Main({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("home");
  const [focusSearch, setFocusSearch] = useState(0);
  const [focusOffers, setFocusOffers] = useState(0);
  const [offerQuery, setOfferQuery] = useState<{ q: string; n: number } | null>(null);
  const title = TABS.find((t) => t.key === tab)!.title;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <View style={[s.row, { paddingHorizontal: 18, paddingVertical: 10 }]}>
        <Text style={{ flex: 1, fontSize: 26, fontWeight: "800", color: C.ink }}>{title}</Text>
        {tab !== "best" && <Pressable onPress={() => { if (tab === "offers") setFocusOffers((n) => n + 1); else { setTab("best"); setFocusSearch((n) => n + 1); } }} accessibilityLabel={tab === "offers" ? "Search offers" : "Find the best card"} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff", borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" }}><Ionicons name="search" size={18} color={C.ink} /></Pressable>}
      </View>
      <View style={{ flex: 1 }}>
        {tab === "home" && <HomeScreen onSearch={() => { setTab("best"); setFocusSearch((n) => n + 1); }} onNavigate={(t, q) => { if (t === "offers" && q) setOfferQuery((o) => ({ q, n: (o?.n ?? 0) + 1 })); setTab(t); }} />}
        {tab === "best" && <BestScreen focusSearch={focusSearch} />}
        {tab === "offers" && <OffersScreen focusSearch={focusOffers} query={offerQuery} />}
        {tab === "wallet" && <WalletScreen />}
        {tab === "more" && <SettingsScreen name={name} onSignOut={onSignOut} />}
      </View>
      <TabBar tab={tab} onChange={setTab} />
    </SafeAreaView>
  );
}

export default function App() {
  const [state, setState] = useState<"loading" | "out" | "in">("loading");
  const [name, setName] = useState("");
  useEffect(() => { void getToken().then((t) => setState(t ? "in" : "out")); setSignedOutHandler(() => setState("out")); }, []);
  const out = useCallback(async () => { await signOut(); setState("out"); }, []);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {state === "loading" ? <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={C.accent} /></View>
        : state === "out" ? <SignIn onSignedIn={(n) => { setName(n); setState("in"); }} />
        : <Main name={name} onSignOut={out} />}
    </SafeAreaProvider>
  );
}
