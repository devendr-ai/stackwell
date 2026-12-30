import { RefreshControl, ScrollView, Text, View } from "react-native";
import type { WalletCard } from "../types";
import { Card, CardImage, ErrorBox, Loading, money0, s } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";

export function WalletScreen() {
  const { data, error, refreshing, reload } = useData<WalletCard[]>("/api/mobile/wallet");
  if (!data) return error ? <View style={{ padding: 16 }}><ErrorBox message={error} onRetry={reload} /></View> : <Loading />;
  const withLimit = data.filter((c) => c.limitCents && c.balanceCents != null);
  const bal = withLimit.reduce((x, c) => x + (c.balanceCents ?? 0), 0);
  const lim = withLimit.reduce((x, c) => x + (c.limitCents ?? 0), 0);
  const rewards = data.reduce((x, c) => x + (c.rewardsCents ?? 0), 0);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}>
      <Card>
        <View style={{ flexDirection: "row" }}>
          {[["Balance", money0(bal)], ["Credit limit", money0(lim)], ["Utilization", lim ? `${((bal / lim) * 100).toFixed(1)}%` : "—"]].map(([l, v]) => <View key={l} style={{ flex: 1 }}><Text style={s.muted}>{l}</Text><Text style={{ fontSize: 20, fontWeight: "800", color: C.ink }}>{v}</Text></View>)}
        </View>
        {rewards > 0 && <View style={[s.row, { marginTop: 12, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12, justifyContent: "space-between" }]}><Text style={s.muted}>Rewards on hand</Text><Text style={{ fontSize: 24, fontWeight: "800", color: C.good }}>{money0(rewards)}</Text></View>}
      </Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {data.map((c) => (
          <Card key={`${c.name}${c.last4}`} style={{ width: "47.5%", padding: 10 }}>
            <View style={{ alignItems: "center" }}><CardImage uri={c.image} name={c.name} width={140} /></View>
            <Text style={{ fontWeight: "700", color: C.ink, marginTop: 6 }} numberOfLines={1}>{c.name}</Text>
            <View style={{ flexDirection: "row", marginTop: 6 }}>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "800", color: C.danger }}>{money0(c.balanceCents)}</Text><Text style={s.muted}>Balance</Text></View>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "800", color: C.good }}>{money0(c.rewardsCents)}</Text><Text style={s.muted}>Rewards</Text></View>
            </View>
            <Text style={[s.muted, { marginTop: 6 }]}>{c.last4 ?? "••••"}{c.limitCents && c.balanceCents != null ? ` · ${((c.balanceCents / c.limitCents) * 100).toFixed(0)}% used` : ""}</Text>
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}
