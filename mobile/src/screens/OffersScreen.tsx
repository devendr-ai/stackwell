import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import type { Offer, Offers } from "../types";
import { Bar, Btn, Card, ErrorBox, H, Loading, Logo, money, money0, Pill, s, shortDate } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";
import { ConnectBank, type BankTarget } from "./ConnectBank";

const BANKS: BankTarget[] = [
  { issuer: "amex", name: "American Express", host: "americanexpress.com", offersUrl: "https://global.americanexpress.com/offers/eligible", hint: "Sign in. Stackwell opens your Amex Offers by itself.",
    pages: [{ url: "https://global.americanexpress.com/offers/eligible", label: "Available offers" }, { url: "https://global.americanexpress.com/offers/enrolled", label: "Added to Card" }] },
  { issuer: "chase", name: "Chase", host: "chase.com", offersUrl: "https://secure.chase.com/web/auth/dashboard", hint: "Sign in, tap your card, then scroll to Chase Offers and tap See all." },
  { issuer: "citi", name: "Citi", host: "citi.com", offersUrl: "https://online.citi.com/US/ag/products-offers/merchantoffers", hint: "Sign in, then open Citi Merchant Offers for your card." },
  { issuer: "capital_one", name: "Capital One", host: "capitalone.com", offersUrl: "https://myaccounts.capitalone.com/", hint: "Sign in, tap your card, then open Offers." },
  { issuer: "bank_of_america", name: "Bank of America", host: "bankofamerica.com", offersUrl: "https://secure.bankofamerica.com/login/sign-in/signOnV2Screen.go", hint: "Sign in, then open BankAmeriDeals (under your card or in the menu)." },
  { issuer: "wells_fargo", name: "Wells Fargo", host: "wellsfargo.com", offersUrl: "https://connect.secure.wellsfargo.com/auth/login/present", hint: "Sign in, then open My Wells Fargo Deals." },
  { issuer: "us_bank", name: "U.S. Bank", host: "usbank.com", offersUrl: "https://onlinebanking.usbank.com/auth/login/", hint: "Sign in, tap your card, then open its offers or deals." },
];

function OfferRow({ o }: { o: Offer }) {
  const p = o.progress;
  return (
    <Card style={{ padding: 14 }}>
      <View style={s.row}>
        <Logo uri={o.logo} name={o.merchant} />
        <View style={{ flex: 1 }}>
          <Text style={s.muted} numberOfLines={1}>{o.merchant}</Text>
          <Text style={{ fontSize: 18, fontWeight: "800", color: C.good }} numberOfLines={2}>{o.reward}</Text>
        </View>
        <Pill tone={o.state === "activated" ? "good" : "warn"} text={o.state === "activated" ? "Added" : "Not added"} />
      </View>
      {o.reason ? <Text style={{ marginTop: 6, color: C.accentDark, fontSize: 12.5, fontWeight: "600" }}>{o.reason}</Text> : null}
      {p && o.minSpendCents ? (
        <View style={{ marginTop: 8 }}><Bar value={p.pct ?? 0} tone={p.qualified ? C.good : C.amber} /><Text style={[s.muted, { marginTop: 4 }]}>{p.qualified ? `Qualified: ${money(p.earnedCents)} credit expected` : `Spent ${money(p.spentCents)} of ${money(o.minSpendCents)}`}</Text></View>
      ) : p && p.purchases ? <Text style={[s.muted, { marginTop: 6, color: C.good }]}>{money(p.spentCents)} spent here since added · about {money(p.earnedCents)} back</Text> : null}
      <Text style={[s.muted, { marginTop: 6 }]} numberOfLines={1}>{o.card}{o.expiresOn ? ` · ends ${shortDate(o.expiresOn)}` : ""}</Text>
      {o.addUrl ? <Pressable onPress={() => Linking.openURL(o.addUrl!)}><Text style={{ marginTop: 6, color: C.accentDark, fontWeight: "700" }}>Add at your bank ›</Text></Pressable> : null}
    </Card>
  );
}

export function OffersScreen() {
  const { data, error, refreshing, reload } = useData<Offers>("/api/mobile/offers");
  const [bank, setBank] = useState<(typeof BANKS)[number] | null>(null);
  const [showRest, setShowRest] = useState(false);
  if (!data) return error ? <View style={{ padding: 16 }}><ErrorBox message={error} onRetry={reload} /></View> : <Loading />;
  const picked = data.offers.filter((o) => o.tier !== "other");
  const rest = data.offers.filter((o) => o.tier === "other");
  const held = new Map(data.banks.map((b) => [b.issuer, b]));
  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {[["Open offers", String(data.summary.openOffers)], ["Offer value", money0(data.summary.offerValueCents)], ["Saved this year", money0(data.summary.savedYearCents)], ["Ending in 7 days", String(data.summary.endingSoon)]].map(([l, v]) => (
            <Card key={l} style={{ width: "48%", padding: 12 }}><Text style={s.muted}>{l}</Text><Text style={{ fontSize: 22, fontWeight: "800", color: C.ink }}>{v}</Text></Card>
          ))}
        </View>

        <Card>
          <H sub="Sign in to your bank inside Stackwell; it reads your offers and keeps this list current.">Sync offers from your banks</H>
          {BANKS.map((b) => {
            const h = held.get(b.issuer);
            const synced = h?.cards.filter((c) => c.syncedAt).length ?? 0;
            const stale = h?.cards.some((c) => c.stale);
            return (
              <View key={b.issuer} style={[s.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "700", color: C.ink }}>{b.name}</Text>
                  <Text style={[s.muted, stale && h ? { color: C.warn } : null]}>{!h ? "No card from this bank in Stackwell" : synced ? `${h.cards.reduce((x, c) => x + c.count, 0)} offers · ${h.cards.reduce((x, c) => x + c.notAdded, 0)} not added${stale ? " · needs refresh" : ""}` : "Not synced yet"}</Text>
                </View>
                {h ? <Btn small kind={synced && !stale ? "secondary" : "primary"} title={synced ? "Refresh" : "Connect"} onPress={() => setBank(b)} /> : null}
              </View>
            );
          })}
        </Card>

        <H sub="Stores you shop at, then popular brands">Picked for you</H>
        {picked.length === 0 ? <Text style={s.muted}>No offers at stores you shop at or popular brands yet.</Text> : picked.map((o) => <OfferRow key={o.id} o={o} />)}
        {rest.length > 0 && (
          <Pressable onPress={() => setShowRest((v) => !v)} accessibilityRole="button"><Card style={{ padding: 14 }}><Text style={{ fontWeight: "700", color: C.ink }}>{showRest ? "Hide" : "Show"} {rest.length} offers at other brands</Text></Card></Pressable>
        )}
        {showRest && rest.map((o) => <OfferRow key={o.id} o={o} />)}
      </ScrollView>
      <ConnectBank key={bank?.issuer ?? "none"} bank={bank} onClose={(didSync) => { setBank(null); if (didSync) void reload(); }} />
    </>
  );
}
