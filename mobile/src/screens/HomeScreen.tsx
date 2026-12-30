import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { API_BASE } from "../config";
import type { DoNextItem, Home } from "../types";
import { Card, CardImage, ErrorBox, H, Loading, Logo, money, money0, pct, Pill, s, shortDate } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";

const DAY = ["S", "M", "T", "W", "T", "F", "S"];

export function HomeScreen({ onSearch, onNavigate }: { onSearch: () => void; onNavigate: (tab: "offers" | "wallet", query?: string | null) => void }) {
  const { data, error, refreshing, reload } = useData<Home>("/api/mobile/home");
  if (!data) return error ? <View style={{ padding: 16 }}><ErrorBox message={error} onRetry={reload} /></View> : <Loading />;
  const w = data.weekly;
  const max = Math.max(1, ...w.days.map((d) => d.spentCents));
  const spark = Math.max(1, ...data.monthly);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}>
      <View style={{ backgroundColor: C.accentSoft, borderRadius: 24, padding: 20 }}>
        <Text style={s.muted}>Hi {data.firstName || "there"}</Text>
        <Text style={[s.muted, { marginTop: 10, fontWeight: "700", letterSpacing: 1 }]}>REWARDS EARNED IN {data.year}</Text>
        <Text style={s.big} accessibilityLabel={`${money0(data.earnedYearCents)} earned in ${data.year}`}>{money0(data.earnedYearCents)}</Text>
        <View style={[s.row, { marginTop: 6 }]}>{data.thisMonthCents > 0 && <Pill text={`+${money0(data.thisMonthCents)} this month`} />}{data.capturePct != null && <Pill tone="accent" text={`${data.capturePct.toFixed(0)}% captured`} />}</View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 44, marginTop: 14 }} accessibilityElementsHidden>
          {data.monthly.map((v, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (v / spark) * 44), backgroundColor: i === data.monthly.length - 1 ? C.accent : "#F4B9A3", borderRadius: 4 }} />)}
        </View>
        <Pressable onPress={onSearch} accessibilityRole="search" style={{ marginTop: 16, backgroundColor: "#fff", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line }}>
          <Text style={{ color: C.muted, fontSize: 15 }}>🔍  Where are you shopping?</Text>
        </Pressable>
      </View>

      <DoNext items={data.doNext?.items ?? []} total={data.doNext?.total ?? 0} onNavigate={onNavigate} onChanged={reload} />

      <Card>
        <H sub={`${shortDate(w.from)} – ${shortDate(w.to)} · last week`}>Weekly insights</H>
        {w.purchases === 0 ? <Text style={s.muted}>No purchases on file for last week.</Text> : (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[["Earned", money(w.earnedCents), C.goodSoft, C.good], ["Missed", money(w.missedCents), C.warnSoft, C.warn], ["Spent", money0(w.spentCents), C.surface2, C.ink]].map(([l, v, bg, fg]) => (
                <View key={l} style={{ flex: 1, backgroundColor: bg, borderRadius: 14, padding: 10, alignItems: "center" }}><Text style={{ fontSize: 18, fontWeight: "800", color: fg }}>{v}</Text><Text style={{ fontSize: 12, color: fg, fontWeight: "600" }}>{l}</Text></View>
              ))}
            </View>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 14 }}>
              {w.days.map((d, i) => (
                <View key={d.date} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                  <View style={{ height: 84, width: "100%", justifyContent: "flex-end" }}><View style={{ height: d.spentCents ? Math.max(5, (d.spentCents / max) * 84) : 2, backgroundColor: C.accent, borderRadius: 5, opacity: d.spentCents ? 1 : 0.25 }} /></View>
                  <Text style={{ fontSize: 12, color: C.muted }}>{DAY[i]}</Text>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: d.wrongCard ? C.amber : "transparent" }} />
                </View>
              ))}
            </View>
            <Text style={[s.muted, { marginTop: 6 }]}>Orange dot: another card would have earned more.</Text>
          </>
        )}
      </Card>

      <Card>
        <H sub={`${data.offers.openOffers} open · ${money0(data.offers.offerValueCents)} available`}>Saved with offers</H>
        <Text style={{ fontSize: 30, fontWeight: "800", color: C.good }}>{money0(data.offers.savedYearCents)}</Text>
        {data.offers.endingSoon > 0 && <Text style={[s.muted, { color: C.warn, marginTop: 4 }]}>{data.offers.endingSoon} offer{data.offers.endingSoon === 1 ? "" : "s"} ending in 7 days</Text>}
      </Card>

      <Card>
        <H>Best card by category</H>
        {data.best.map((b) => (
          <View key={b.category} style={[s.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }]}>
            <View style={{ flex: 1 }}><Text style={{ fontWeight: "700", color: C.ink }}>{b.label}</Text><Text style={s.muted} numberOfLines={1}>{b.card ?? "No active card"}</Text></View>
            {b.ratePct != null && <Pill text={pct(b.ratePct)} />}
            <CardImage uri={b.image} name={b.card ?? ""} width={64} />
          </View>
        ))}
      </Card>

      <Card>
        <H>Recent transactions</H>
        {data.recent.length === 0 ? <Text style={s.muted}>No transactions yet.</Text> : data.recent.map((r) => (
          <View key={r.id} style={[s.row, { paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }]}>
            <Logo uri={r.logo} name={r.merchant} size={36} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: "600", color: C.ink }} numberOfLines={1}>{r.merchant}</Text><Text style={s.muted} numberOfLines={1}>{r.last4 ?? "••••"} · {r.card}</Text></View>
            <View style={{ alignItems: "flex-end", gap: 2 }}><Text style={{ fontWeight: "700", color: r.amountCents < 0 ? C.good : C.ink }}>{r.amountCents < 0 ? `−${money(-r.amountCents)}` : money(r.amountCents)}</Text>{r.ratePct != null && <Pill text={pct(r.ratePct)} />}</View>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const ICON: Record<DoNextItem["kind"], { name: keyof typeof Ionicons.glyphMap; fg: string; bg: string }> = {
  reconnect: { name: "warning-outline", fg: C.danger, bg: C.dangerSoft }, activate: { name: "flash-outline", fg: C.warn, bg: C.warnSoft },
  credit: { name: "gift-outline", fg: C.good, bg: C.goodSoft }, bonus: { name: "flag-outline", fg: C.accentDark, bg: C.accentSoft },
  renewal: { name: "calendar-outline", fg: C.warn, bg: C.warnSoft }, offer: { name: "pricetag-outline", fg: C.accentDark, bg: C.accentSoft },
};

/** The top things worth doing now. Shows nothing when there is nothing to do. */
function DoNext({ items, total, onNavigate, onChanged }: { items: DoNextItem[]; total: number; onNavigate: (tab: "offers" | "wallet", query?: string | null) => void; onChanged: () => void }) {
  const [gone, setGone] = useState<string[]>([]);
  const shown = items.filter((i) => !gone.includes(i.key));
  if (!shown.length) return null;
  const open = (i: DoNextItem) => {
    if (i.action.tab) return onNavigate(i.action.tab, i.action.query);
    void WebBrowser.openBrowserAsync(i.action.external ? i.action.href : `${API_BASE}${i.action.href}`);
  };
  const hide = async (i: DoNextItem) => {
    setGone((g) => [...g, i.key]);
    try { await api("/api/mobile/do-next", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: i.key }) }); onChanged(); }
    catch { setGone((g) => g.filter((k) => k !== i.key)); }
  };
  return (
    <Card>
      <View style={[s.row, { justifyContent: "space-between", marginBottom: 4 }]}>
        <Text style={s.h}>Do next</Text>
        {total > items.length && <Pressable onPress={() => WebBrowser.openBrowserAsync(`${API_BASE}/notifications`)}><Text style={{ color: C.accentDark, fontWeight: "700" }}>See all {total}</Text></Pressable>}
      </View>
      {shown.map((i, n) => {
        const ic = ICON[i.kind];
        return (
          <View key={i.key} style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: n ? 1 : 0, borderTopColor: C.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: ic.bg, alignItems: "center", justifyContent: "center" }}><Ionicons name={ic.name} size={19} color={ic.fg} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "700", color: C.ink, fontSize: 15 }}>{i.title}</Text>
              {i.valueCents ? <Text style={{ color: C.good, fontWeight: "700", fontSize: 12.5, marginTop: 1 }}>{money0(i.valueCents)} at stake</Text> : null}
              <Text style={[s.muted, { marginTop: 2 }]}>{i.detail}</Text>
              <View style={[s.row, { marginTop: 8, gap: 8 }]}>
                <Pressable onPress={() => open(i)} accessibilityRole="button" style={({ pressed }) => [{ backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 4 }, pressed && { opacity: 0.85 }]}>
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>{i.action.label}</Text>
                  {!i.action.tab && <Ionicons name="open-outline" size={13} color="#fff" />}
                </Pressable>
                {i.hideable && <Pressable onPress={() => hide(i)} accessibilityRole="button" accessibilityLabel={`Hide: ${i.title}`} hitSlop={8} style={{ paddingHorizontal: 8, paddingVertical: 7 }}><Text style={{ color: C.muted, fontWeight: "700", fontSize: 13 }}>Hide</Text></Pressable>}
              </View>
            </View>
          </View>
        );
      })}
    </Card>
  );
}
