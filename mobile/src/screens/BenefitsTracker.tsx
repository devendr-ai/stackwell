import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { BenefitTracker, Worth } from "../types";
import { Card, CardImage, ErrorBox, Loading, money0, s } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";

const TONE: Record<Worth["tone"], string> = { good: C.good, warn: C.warn, danger: C.danger, neutral: C.muted };

/** Redeemed as a fill, the fee as a marker, the year's credit value as the full track. */
function WorthBar({ redeemed, fee, value }: { redeemed: number; fee: number; value: number }) {
  const max = Math.max(value, fee, redeemed, 1);
  return (
    <View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: C.surface2 }}>
        <View style={{ width: `${Math.min(100, (redeemed / max) * 100)}%`, height: "100%", borderRadius: 5, backgroundColor: fee > 0 && redeemed >= fee ? C.good : C.accent }} />
        {fee > 0 && <View style={{ position: "absolute", left: `${Math.min(99, (fee / max) * 100)}%`, top: -4, width: 2, height: 18, borderRadius: 1, backgroundColor: C.ink }} />}
      </View>
      <View style={[s.row, { justifyContent: "space-between", marginTop: 6 }]}>
        <View style={{ flex: 1 }}><Text style={{ fontWeight: "800", color: C.ink }}>{money0(redeemed)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Redeemed</Text></View>
        <View style={{ flex: 1, alignItems: "center" }}>{fee > 0 && <><Text style={{ fontWeight: "800", color: C.ink }}>{money0(fee)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Annual fee</Text></>}</View>
        <View style={{ flex: 1, alignItems: "flex-end" }}><Text style={{ fontWeight: "800", color: C.ink }}>{money0(value)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Est. value / yr</Text></View>
      </View>
    </View>
  );
}

function Verdict({ w }: { w: Worth }) {
  return (
    <View style={{ backgroundColor: C.surface2, borderRadius: 12, padding: 12, marginTop: 12 }}>
      <Text style={[s.muted, { fontSize: 12 }]}>Are you getting your money&apos;s worth?</Text>
      <Text style={{ color: C.ink, marginTop: 2, lineHeight: 20 }}><Text style={{ fontWeight: "800", color: TONE[w.tone] }}>{w.answer}</Text> {w.line}</Text>
    </View>
  );
}

/** Are your cards' credits covering their fees? One bar per card. */
export function BenefitsTracker({ onManage }: { onManage: (cardId: string) => void }) {
  const { data, error, reload } = useData<BenefitTracker>("/api/mobile/benefits");
  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />;
  const main = data.cards.filter((c) => c.hasCredits || c.feeCents > 0);
  const basic = data.cards.filter((c) => !c.hasCredits && c.feeCents === 0);
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text style={s.h}>All cards</Text>
        <Text style={[s.muted, { marginBottom: 12 }]}>Redeemed in the last 12 months</Text>
        <WorthBar redeemed={data.total.redeemedCents} fee={data.total.feeCents} value={data.total.estValueCents} />
        <Verdict w={{ tone: data.total.tone, answer: data.total.line.split(".")[0] + ".", line: data.total.line.slice(data.total.line.indexOf(".") + 1).trim() }} />
      </Card>
      {main.map((c) => {
        const behind = c.feeCents > 0 && c.redeemedCents < c.feeCents;
        return (
          <Card key={c.cardId}>
            <View style={[s.row, { marginBottom: 12 }]}>
              <CardImage uri={c.image} name={c.name} width={76} />
              <View style={{ flex: 1 }}>
                {c.autoTracked && <Text style={{ color: C.accentDark, fontWeight: "700", fontSize: 12 }}>● Auto-tracked</Text>}
                <Text style={{ fontWeight: "800", color: C.ink, fontSize: 15 }} numberOfLines={2}>{c.name}</Text>
                <Text style={s.muted}>{c.feeCents ? `${money0(c.feeCents)} annual fee` : "No annual fee"}</Text>
              </View>
            </View>
            <WorthBar redeemed={c.redeemedCents} fee={c.feeCents} value={c.estValueCents} />
            <Verdict w={c.worth} />
            <Pressable onPress={() => onManage(c.cardId)} accessibilityRole="button" style={({ pressed }) => [{ marginTop: 12, borderRadius: 12, paddingVertical: 11, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, backgroundColor: behind ? C.ink : C.surface, borderWidth: behind ? 0 : 1, borderColor: C.line }, pressed && { opacity: 0.85 }]}>
              <Text style={{ fontWeight: "700", color: behind ? "#fff" : C.ink }}>Manage benefits</Text><Ionicons name="arrow-forward" size={15} color={behind ? "#fff" : C.ink} />
            </Pressable>
          </Card>
        );
      })}
      {basic.length > 0 && <Text style={[s.muted, { paddingHorizontal: 4 }]}>Basic benefits only, no annual fee: {basic.map((c) => c.name).join(", ")}.</Text>}
    </View>
  );
}
