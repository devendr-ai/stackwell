import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { FlatList, Linking, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Offer, Offers } from "../types";
import { Bar, Btn, Card, ErrorBox, H, Loading, Logo, money, money0, s, shortDate } from "../ui";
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

type Filter = "foryou" | "all" | "notadded" | "added" | "ending";
const FILTERS: [Filter, string][] = [["foryou", "For you"], ["all", "All"], ["notadded", "Not added"], ["added", "Added"], ["ending", "Ending soon"]];
const soon = (iso: string | null) => !!iso && Date.parse(`${iso}T00:00:00Z`) - Date.now() <= 7 * 86400000;

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: on ? C.accent : "#fff", borderWidth: 1, borderColor: on ? C.accent : C.line }}><Text style={{ fontWeight: "700", fontSize: 13, color: on ? "#fff" : C.ink }}>{label}</Text></Pressable>;
}

function OfferRow({ o }: { o: Offer }) {
  const p = o.progress;
  const n = o.cards.length;
  const addUrl = o.cards.find((c) => c.addUrl)?.addUrl ?? null;
  return (
    <Card style={{ padding: 14, marginBottom: 10 }}>
      <View style={s.row}>
        <Logo uri={o.logo} name={o.merchant} />
        <View style={{ flex: 1 }}>
          <Text style={s.muted} numberOfLines={1}>{o.merchant}</Text>
          <Text style={{ fontSize: 18, fontWeight: "800", color: C.good }} numberOfLines={2}>{o.reward}</Text>
        </View>
        {o.expiresOn && soon(o.expiresOn) ? <Text style={{ fontSize: 12, fontWeight: "700", color: C.warn }}>ends {shortDate(o.expiresOn)}</Text> : null}
      </View>
      {o.reason ? <Text style={{ marginTop: 6, color: C.accentDark, fontSize: 12.5, fontWeight: "600" }}>{o.reason}</Text> : null}
      {p && o.minSpendCents ? (
        <View style={{ marginTop: 8 }}><Bar value={p.pct ?? 0} tone={p.qualified ? C.good : C.amber} /><Text style={[s.muted, { marginTop: 4 }]}>{p.qualified ? `Qualified: ${money(p.earnedCents)} credit expected` : `Spent ${money(p.spentCents)} of ${money(o.minSpendCents)}`}</Text></View>
      ) : null}
      <Text style={[s.muted, { marginTop: 6 }]} numberOfLines={2}>
        {n > 1 ? `On ${n} cards · ${o.addedCount ? `added on ${o.addedCount}` : "not added yet"}: ` : o.addedCount ? "Added · " : "Not added · "}
        {o.cards.map((c) => c.name).join(", ")}{o.expiresOn && !soon(o.expiresOn) ? ` · ends ${shortDate(o.expiresOn)}` : ""}
      </Text>
      {addUrl && o.addedCount < n ? <Pressable onPress={() => Linking.openURL(addUrl)}><Text style={{ marginTop: 6, color: C.accentDark, fontWeight: "700" }}>Add at your bank ›</Text></Pressable> : null}
    </Card>
  );
}

export function OffersScreen({ focusSearch, query }: { focusSearch: number; query?: { q: string; n: number } | null }) {
  const { data, error, refreshing, reload } = useData<Offers>("/api/mobile/offers");
  const [bank, setBank] = useState<BankTarget | null>(null);
  const [banksOpen, setBanksOpen] = useState(false);
  const [q, setQ] = useState(query?.q ?? "");
  const [filter, setFilter] = useState<Filter>("foryou");
  const [card, setCard] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { if (focusSearch) setTimeout(() => input.current?.focus(), 200); }, [focusSearch]);

  const cards = useMemo(() => [...new Set((data?.offers ?? []).flatMap((o) => o.cards.map((c) => c.name)))], [data]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.offers ?? []).filter((o) => {
      if (needle && !`${o.merchant} ${o.reward} ${o.cards.map((c) => c.name).join(" ")}`.toLowerCase().includes(needle)) return false;
      if (card && !o.cards.some((c) => c.name === card)) return false;
      if (needle) return true; // a search looks through everything
      if (filter === "foryou") return o.tier !== "other";
      if (filter === "notadded") return o.addedCount < o.cards.length;
      if (filter === "added") return o.addedCount > 0;
      if (filter === "ending") return soon(o.expiresOn);
      return true;
    });
  }, [data, q, filter, card]);

  if (!data) return error ? <View style={{ padding: 16 }}><ErrorBox message={error} onRetry={reload} /></View> : <Loading />;
  const held = new Map(data.banks.map((b) => [b.issuer, b]));
  const stale = data.banks.filter((b) => b.cards.some((c) => c.stale)).length;
  const sm = data.summary;

  const header = (
    <View style={{ gap: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[["Open", String(sm.openOffers)], ["Value", money0(sm.offerValueCents)], ["Saved", money0(sm.savedYearCents)], ["Ending", String(sm.endingSoon)]].map(([l, v]) => (
          <View key={l} style={{ flex: 1, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 10 }}><Text style={[s.muted, { fontSize: 12 }]}>{l}</Text><Text style={{ fontSize: 17, fontWeight: "800", color: C.ink }} numberOfLines={1}>{v}</Text></View>
        ))}
      </View>
      <Pressable onPress={() => setBanksOpen(true)} accessibilityRole="button" style={[s.row, { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: stale ? C.amber : C.line, padding: 12 }]}>
        <Ionicons name="sync" size={18} color={C.accentDark} />
        <View style={{ flex: 1 }}><Text style={{ fontWeight: "700", color: C.ink }}>Sync offers from your banks</Text><Text style={s.muted}>{data.banks.length} bank{data.banks.length === 1 ? "" : "s"} with cards{stale ? ` · ${stale} need${stale === 1 ? "s" : ""} refresh` : ""}</Text></View>
        <Ionicons name="chevron-forward" size={18} color={C.muted} />
      </Pressable>
      <View style={[s.row, { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12 }]}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput ref={input} value={q} onChangeText={setQ} placeholder="Search offers: store, reward or card" placeholderTextColor={C.muted} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" accessibilityLabel="Search offers" style={{ flex: 1, paddingVertical: 12, fontSize: 16, color: C.ink }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} on={!q && filter === k} onPress={() => { setFilter(k); setQ(""); }} />)}
      </ScrollView>
      {cards.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All cards" on={!card} onPress={() => setCard(null)} />
          {cards.map((c) => <Chip key={c} label={c} on={card === c} onPress={() => setCard(card === c ? null : c)} />)}
        </ScrollView>
      )}
      <Text style={s.muted}>{list.length} offer{list.length === 1 ? "" : "s"}{q ? ` matching “${q}”` : filter === "foryou" ? " at stores you shop at or popular brands" : ""}</Text>
    </View>
  );

  return (
    <>
      <FlatList
        data={list}
        keyExtractor={(o) => o.id}
        renderItem={({ item }) => <OfferRow o={item} />}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={[s.muted, { textAlign: "center", marginTop: 20 }]}>{q ? "No offers match. Try another store name." : "Nothing here yet."}</Text>}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}
      />
      <Modal visible={banksOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setBanksOpen(false)}>
        <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}><Text style={{ fontSize: 22, fontWeight: "800", color: C.ink }}>Sync from your banks</Text><Pressable onPress={() => setBanksOpen(false)}><Text style={{ fontSize: 16, color: C.accentDark, fontWeight: "700" }}>Done</Text></Pressable></View>
          <Card>
            <H sub="Sign in to your bank inside Stackwell; it reads your offers and keeps this list current.">Banks</H>
            {BANKS.map((b) => {
              const h = held.get(b.issuer);
              const synced = h?.cards.filter((c) => c.syncedAt).length ?? 0;
              const st = h?.cards.some((c) => c.stale);
              return (
                <View key={b.issuer} style={[s.row, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "700", color: C.ink }}>{b.name}</Text>
                    <Text style={[s.muted, st && h ? { color: C.warn } : null]}>{!h ? "No card from this bank in Stackwell" : synced ? `${h.cards.reduce((x, c) => x + c.count, 0)} offers · ${h.cards.reduce((x, c) => x + c.notAdded, 0)} not added${st ? " · needs refresh" : ""}` : "Not synced yet"}</Text>
                  </View>
                  {h ? <Btn small kind={synced && !st ? "secondary" : "primary"} title={synced ? "Refresh" : "Connect"} onPress={() => { setBanksOpen(false); setTimeout(() => setBank(b), 350); }} /> : null}
                </View>
              );
            })}
          </Card>
        </ScrollView>
      </Modal>
      <ConnectBank key={bank?.issuer ?? "none"} bank={bank} onClose={(didSync) => { setBank(null); if (didSync) void reload(); }} />
    </>
  );
}
