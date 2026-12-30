import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import type { Home } from "../types";
import { Card, CardImage, ErrorBox, H, Loading, Logo, money, money0, pct, Pill, s, shortDate } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";

const DAY = ["S", "M", "T", "W", "T", "F", "S"];

export function HomeScreen({ onSearch }: { onSearch: () => void }) {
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

      {data.activate.map((a) => (
        <Card key={a.card} style={{ backgroundColor: C.warnSoft, borderColor: "#F3D99A" }}>
          <Text style={{ fontWeight: "700", color: C.warn }}>Activate {a.multiplier}% on {a.card} for {a.label}</Text>
          <Text style={[s.muted, { color: C.warn, marginTop: 2 }]}>{a.title}</Text>
          {a.url ? <Pressable onPress={() => Linking.openURL(a.url!)}><Text style={{ marginTop: 8, color: C.accentDark, fontWeight: "700" }}>Activate now ›</Text></Pressable> : null}
        </Card>
      ))}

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
