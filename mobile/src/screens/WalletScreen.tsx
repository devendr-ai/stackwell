import { useMemo, useRef, useState, type ComponentRef } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import type { CardDetail } from "../types";
import { Bar, Card, CardImage, ErrorBox, Loading, money, money0, s, shortDate } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";
import { BenefitsTracker } from "./BenefitsTracker";

const TONE = { good: [C.good, C.goodSoft], warn: [C.warn, C.warnSoft], danger: [C.danger, C.dangerSoft], neutral: [C.muted, C.surface2] } as const;
const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Wallet: a strip of your cards, swipe between them, and everything about the one you pick. */
export function WalletScreen() {
  const { data, error, refreshing, reload } = useData<CardDetail[]>("/api/mobile/cards");
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<"details" | "balance">("details");
  const [view, setView] = useState<"cards" | "tracker">("cards");
  const hero = useRef<ComponentRef<typeof FlatList<CardDetail>>>(null);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);

  if (!data) return error ? <View style={{ padding: 16 }}><ErrorBox message={error} onRetry={reload} /></View> : <Loading />;
  if (!data.length) return <View style={{ padding: 16 }}><Card><Text style={s.h}>No cards yet</Text><Text style={[s.muted, { marginTop: 4 }]}>Add cards on the Stackwell website. They show up here.</Text></Card></View>;
  const i = Math.min(index, data.length - 1);
  const c = data[i];
  const go = (n: number) => {
    const next = Math.max(0, Math.min(data.length - 1, n));
    setIndex(next);
    hero.current?.scrollToIndex({ index: next, animated: true });
    strip.current?.scrollTo({ x: Math.max(0, next * 72 - width / 2 + 36), animated: true });
  };
  const pageW = width - 32;
  const toggle = (
    <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 4 }} accessibilityRole="tablist">
      {([["cards", "My cards"], ["tracker", "Benefits tracker"]] as const).map(([k, l]) => (
        <Pressable key={k} onPress={() => setView(k)} accessibilityRole="tab" accessibilityState={{ selected: view === k }}
          style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: view === k ? C.ink : C.surface, borderWidth: view === k ? 0 : 1, borderColor: C.line }}>
          <Text style={{ fontWeight: "700", color: view === k ? "#fff" : C.ink }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (view === "tracker") return (
    <ScrollView key="tracker" contentContainerStyle={{ paddingBottom: 120, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}>
      {toggle}
      <View style={{ paddingHorizontal: 16 }}><BenefitsTracker onManage={(id) => { const n = data.findIndex((d) => d.id === id); if (n >= 0) setIndex(n); setTab("details"); setView("cards"); }} /></View>
    </ScrollView>
  );

  return (
    <ScrollView key="cards" contentContainerStyle={{ paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={C.accent} />}>
      {toggle}
      {data.length > 1 && (
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x: Math.max(0, i * 72 - width / 2 + 36), y: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
          {data.map((d, n) => (
            <Pressable key={d.id} onPress={() => go(n)} accessibilityRole="tab" accessibilityState={{ selected: n === i }} accessibilityLabel={d.name}
              style={{ padding: 3, borderRadius: 9, borderWidth: 2, borderColor: n === i ? C.accent : "transparent", opacity: n === i ? 1 : 0.6 }}>
              <CardImage uri={d.image} name={d.name} width={58} />
              {n === i && <View style={{ position: "absolute", top: -6, right: -6, backgroundColor: C.accent, borderRadius: 9, width: 18, height: 18, alignItems: "center", justifyContent: "center" }}><Ionicons name="checkmark" size={12} color="#fff" /></View>}
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View>
        <FlatList ref={hero} data={data} horizontal pagingEnabled initialScrollIndex={i} showsHorizontalScrollIndicator={false} keyExtractor={(d) => d.id}
          getItemLayout={(_, n) => ({ length: width, offset: width * n, index: n })}
          onMomentumScrollEnd={(e) => { const n = Math.round(e.nativeEvent.contentOffset.x / width); if (n !== i) { setIndex(n); strip.current?.scrollTo({ x: Math.max(0, n * 72 - width / 2 + 36), animated: true }); } }}
          renderItem={({ item }) => <View style={{ width, alignItems: "center", paddingVertical: 16 }}><CardImage uri={item.image} name={item.name} width={Math.min(300, width - 96)} /></View>} />
        {i > 0 && <Arrow side="left" onPress={() => go(i - 1)} />}
        {i < data.length - 1 && <Arrow side="right" onPress={() => go(i + 1)} />}
      </View>

      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <View style={{ alignItems: "center" }}>
          <Text style={{ fontSize: 20, fontWeight: "800", color: C.ink, textAlign: "center" }}>{c.name}</Text>
          <Text style={[s.muted, { marginTop: 2 }]}>{c.issuer} · {c.network}{c.last4 ? ` ··${c.last4}` : ""}</Text>
        </View>
        <Segmented value={tab} onChange={setTab} />
        {tab === "details" ? <Details c={c} key={c.id} width={pageW} /> : <Balance c={c} />}
      </View>
    </ScrollView>
  );
}

function Arrow({ side, onPress }: { side: "left" | "right"; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={side === "left" ? "Previous card" : "Next card"} hitSlop={10}
      style={{ position: "absolute", top: "50%", marginTop: -18, [side]: 12, width: 36, height: 36, borderRadius: 18, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={side === "left" ? "chevron-back" : "chevron-forward"} size={18} color={C.ink} />
    </Pressable>
  );
}

function Segmented({ value, onChange }: { value: "details" | "balance"; onChange: (v: "details" | "balance") => void }) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: C.surface2, borderRadius: 12, padding: 3 }} accessibilityRole="tablist">
      {(["details", "balance"] as const).map((k) => (
        <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: value === k }}
          style={{ flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: "center", backgroundColor: value === k ? C.surface : "transparent" }}>
          <Text style={{ fontWeight: "700", color: value === k ? C.ink : C.muted }}>{k === "details" ? "Details" : "Balance"}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return <Card><View style={[s.row, { justifyContent: "space-between", marginBottom: 10 }]}><Text style={s.h}>{title}</Text>{right}</View>{children}</Card>;
}

function Stat({ label, value, tone = C.ink }: { label: string; value: string; tone?: string }) {
  return <View style={{ flex: 1 }}><Text style={s.muted}>{label}</Text><Text style={{ fontSize: 22, fontWeight: "800", color: tone, marginTop: 2 }}>{value}</Text></View>;
}

function Details({ c, width }: { c: CardDetail; width: number }) {
  const [showCalc, setShowCalc] = useState(false);
  const [moreBenefits, setMoreBenefits] = useState(false);
  const fee = c.fee.feeCents;
  const [fg, bg] = TONE[c.verdict.tone];
  return (
    <>
      <Section title="Last 30 days">
        <View style={{ flexDirection: "row" }}><Stat label="Rewards earned" value={money(c.last30.earnedCents)} tone={C.good} /><Stat label="Amount spent" value={money0(c.last30.spentCents)} /></View>
      </Section>

      <PointsCalculator c={c} />

      <Card style={{ borderColor: fee ? bg : C.line }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.h}>Annual fee</Text>
            <Text style={[s.body, { marginTop: 6 }]}>
              {fee ? <>Your <Text style={{ fontWeight: "800" }}>{money0(fee)}</Text> fee {c.fee.renewsOn ? <>renews <Text style={{ fontWeight: "800", color: C.accentDark }}>{longDate(c.fee.renewsOn)}</Text>{c.fee.daysToRenewal != null ? ` (in ${c.fee.daysToRenewal} days)` : ""}.</> : "renews once a year. Add the open date on the website to see when."}</> : "This card has no annual fee."}
            </Text>
            <Text style={[s.muted, { marginTop: 10, fontWeight: "600", color: C.ink }]}>{c.verdict.question} <Text style={{ color: fg, fontWeight: "800" }}>{c.verdict.answer}</Text></Text>
            <Text style={[s.muted, { marginTop: 4 }]}>{c.verdict.detail}</Text>
          </View>
          <Stamp text={c.verdict.stamp} color={fg} />
        </View>
        {fee > 0 && c.value && (
          <>
            <Pressable onPress={() => setShowCalc((x) => !x)} accessibilityRole="button" style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text style={{ color: C.accentDark, fontWeight: "700" }}>{showCalc ? "Hide the calculation" : "See the calculation"}</Text>
              <Ionicons name={showCalc ? "chevron-up" : "chevron-down"} size={16} color={C.accentDark} />
            </Pressable>
            {showCalc && <Calculation v={c.value} />}
          </>
        )}
      </Card>

      {c.welcome.map((w) => (
        <Section key={w.title} title="Welcome bonus" right={<Text style={{ color: w.state === "earned" ? C.good : w.state === "at_risk" ? C.danger : C.muted, fontWeight: "700" }}>{w.state === "earned" ? "Earned" : `${w.daysLeft} days left`}</Text>}>
          <Text style={{ fontWeight: "700", color: C.ink }}>{w.reward}</Text>
          <Text style={[s.muted, { marginBottom: 10 }]}>{w.title}</Text>
          <Bar value={w.pct} tone={w.state === "earned" ? C.good : w.state === "at_risk" ? C.danger : C.accent} />
          <View style={[s.row, { justifyContent: "space-between", marginTop: 6 }]}>
            <Text style={s.muted}>Spent {money0(w.spentCents)}</Text>
            <Text style={s.muted}>Goal {money0(w.requiredCents)} by {shortDate(w.deadline)}</Text>
          </View>
          {w.state !== "earned" && <Text style={{ marginTop: 8, color: C.ink, fontWeight: "600" }}>{money0(Math.max(0, w.requiredCents - w.spentCents))} to go{w.daysLeft > 0 ? ` · about ${money0((w.requiredCents - w.spentCents) / w.daysLeft * 7)} a week` : ""}</Text>}
        </Section>
      ))}

      {c.benefits.length > 0 && (
        <Section title="Benefits">
          {fee > 0 && c.benefitsSummary.perYearCents > 0 && <BenefitsBar redeemed={c.benefitsSummary.redeemedCents} fee={fee} total={c.benefitsSummary.perYearCents} width={width - 32} />}
          {(moreBenefits ? c.benefits : c.benefits.slice(0, 5)).map((b, n) => (
            <View key={b.key} style={{ paddingVertical: 10, borderTopWidth: n || (fee > 0 && c.benefitsSummary.perYearCents > 0) ? 1 : 0, borderTopColor: C.line }}>
              <View style={[s.row, { alignItems: "flex-start" }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "700", color: C.ink }}>{b.name}</Text>
                  <Text style={s.muted}>{b.cadence}</Text>
                </View>
                {b.remainingCents != null && b.trackable && <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontWeight: "800", color: b.remainingCents > 0 ? C.accentDark : C.good }}>{b.remainingCents > 0 ? `${money0(b.remainingCents)} left` : "Used"}</Text>
                  {b.daysLeft != null && b.remainingCents > 0 && <Text style={[s.muted, { color: b.daysLeft <= 7 ? C.danger : C.muted }]}>{b.daysLeft} days left</Text>}
                </View>}
              </View>
              {b.remainingCents != null && b.trackable && b.usedCents + b.remainingCents > 0 && <View style={{ marginTop: 6 }}><Bar value={(b.usedCents / (b.usedCents + b.remainingCents)) * 100} tone={C.good} /></View>}
            </View>
          ))}
          {c.benefits.length > 5 && <Pressable onPress={() => setMoreBenefits((x) => !x)} style={{ paddingTop: 8 }}><Text style={{ color: C.accentDark, fontWeight: "700" }}>{moreBenefits ? "Show less" : `Show all ${c.benefits.length}`}</Text></Pressable>}
        </Section>
      )}

      <Section title="How it earns">
        {c.rules.map((r, n) => (
          <View key={n} style={{ flexDirection: "row", gap: 10, paddingVertical: 7, alignItems: "flex-start" }}>
            <View style={{ backgroundColor: C.accentSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, minWidth: 46, alignItems: "center" }}><Text style={{ color: C.accentDark, fontWeight: "800" }}>{r.rate}</Text></View>
            <View style={{ flex: 1 }}><Text style={{ color: C.ink, fontWeight: "600" }}>{r.target}</Text>{r.cap && <Text style={s.muted}>{r.cap}</Text>}</View>
          </View>
        ))}
      </Section>
    </>
  );
}

/** Points calculator: pick how you redeem, type any number of points, see dollars. */
function PointsCalculator({ c }: { c: CardDetail }) {
  const [pick, setPick] = useState(0);
  const [text, setText] = useState(c.points ? String(c.points) : "10000");
  if (c.program.kind === "cash") return null;
  const r = c.redemptions[Math.min(pick, c.redemptions.length - 1)];
  const pts = Number(text.replace(/[^\d]/g, "")) || 0;
  return (
    <Section title="Your points are worth" right={<Text style={[s.muted, { fontWeight: "700" }]}>1 pt = {r.cpp}¢</Text>}>
      {c.points != null && <Text style={[s.muted, { marginBottom: 8 }]}>You have {c.points.toLocaleString("en-US")} {c.program.unit} ≈ <Text style={{ color: C.good, fontWeight: "800" }}>{money0(c.points * r.cpp)}</Text></Text>}
      {c.redemptions.length > 1 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
          {c.redemptions.map((x, n) => (
            <Pressable key={x.key} onPress={() => setPick(n)} accessibilityRole="radio" accessibilityState={{ checked: n === pick }}
              style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: n === pick ? C.accent : C.surface2 }}>
              <Text style={{ color: n === pick ? "#fff" : C.ink, fontWeight: "700", fontSize: 13 }}>{x.label} · {x.cpp}¢</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: C.surface2, borderRadius: 12, paddingHorizontal: 12 }}>
          <TextInput value={text} onChangeText={setText} keyboardType="number-pad" accessibilityLabel={c.program.unit} style={{ flex: 1, paddingVertical: 11, fontSize: 18, fontWeight: "700", color: C.ink }} />
          <Text style={s.muted}>{c.program.unit}</Text>
        </View>
        <Text style={{ fontSize: 18, color: C.muted }}>=</Text>
        <View style={{ flex: 1, backgroundColor: C.goodSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11 }}>
          <Text style={{ fontSize: 18, fontWeight: "800", color: C.good }}>{money(Math.round(pts * r.cpp))}</Text>
        </View>
      </View>
      <Text style={[s.muted, { marginTop: 8, fontSize: 12 }]}>{c.program.name}. {r.note}</Text>
    </Section>
  );
}

function Stamp({ text, color }: { text: string; color: string }) {
  return (
    <View accessibilityLabel={`Verdict: ${text}`} style={{ width: 78, height: 78, borderRadius: 39, borderWidth: 2.5, borderColor: color, borderStyle: "dashed", alignItems: "center", justifyContent: "center", transform: [{ rotate: "-12deg" }], alignSelf: "center" }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: color, alignItems: "center", justifyContent: "center", padding: 4 }}>
        <Text style={{ color, fontWeight: "900", fontSize: 12, textAlign: "center", textTransform: "uppercase", letterSpacing: 0.5 }}>{text}</Text>
      </View>
    </View>
  );
}

function Calculation({ v }: { v: NonNullable<CardDetail["value"]> }) {
  const line = (label: string, cents: number, note?: string) => (
    <View style={{ paddingVertical: 6 }}>
      <View style={[s.row, { justifyContent: "space-between" }]}><Text style={s.body}>{label}</Text><Text style={{ fontWeight: "700", color: cents < 0 ? C.danger : C.good }}>{cents < 0 ? "−" : "+"}{money0(Math.abs(cents))}</Text></View>
      {note && <Text style={[s.muted, { fontSize: 12 }]}>{note}</Text>}
    </View>
  );
  return (
    <View style={{ marginTop: 8, backgroundColor: C.surface2, borderRadius: 14, padding: 12 }}>
      <Text style={[s.muted, { marginBottom: 4 }]}>Since {longDate(v.from)}</Text>
      {line("Credits you used", v.creditsCents)}
      {line("Card-linked offer savings", v.offerSavingsCents)}
      {line("Rewards above a 2% card", v.extraRewardsCents, `Earned ${money0(v.earnedCents)} on ${money0(v.spendCents)}. A no-fee 2% card would earn ${money0(v.baselineCents)}.`)}
      {line("Annual fee", -v.feeCents)}
      <View style={[s.row, { justifyContent: "space-between", borderTopWidth: 1, borderTopColor: C.line, marginTop: 4, paddingTop: 8 }]}>
        <Text style={{ fontWeight: "800", color: C.ink }}>Net value</Text>
        <Text style={{ fontWeight: "900", fontSize: 18, color: v.netCents >= 0 ? C.good : C.danger }}>{v.netCents < 0 ? "−" : "+"}{money0(Math.abs(v.netCents))}</Text>
      </View>
    </View>
  );
}

/** Redeemed, the fee, and what the benefits are worth in a year, on one line. */
function BenefitsBar({ redeemed, fee, total, width }: { redeemed: number; fee: number; total: number; width: number }) {
  const max = Math.max(total, fee, redeemed, 1);
  const feeX = Math.min(width - 2, (fee / max) * width);
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: C.surface2, overflow: "hidden" }}>
        <View style={{ width: Math.min(width, (redeemed / max) * width), height: "100%", backgroundColor: redeemed >= fee ? C.good : C.accent, borderRadius: 5 }} />
      </View>
      <View style={{ position: "absolute", left: feeX, top: -3, width: 2, height: 16, backgroundColor: C.ink }} />
      <View style={[s.row, { justifyContent: "space-between", marginTop: 6 }]}>
        <View><Text style={{ fontWeight: "800", color: C.ink }}>{money0(redeemed)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Used, last 12 mo</Text></View>
        <View style={{ alignItems: "center" }}><Text style={{ fontWeight: "800", color: C.ink }}>{money0(fee)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Annual fee</Text></View>
        <View style={{ alignItems: "flex-end" }}><Text style={{ fontWeight: "800", color: C.ink }}>{money0(total)}</Text><Text style={[s.muted, { fontSize: 12 }]}>Benefits a year</Text></View>
      </View>
    </View>
  );
}

function Balance({ c }: { c: CardDetail }) {
  const b = c.balance;
  const util = useMemo(() => (b.limitCents && b.balanceCents != null ? (b.balanceCents / b.limitCents) * 100 : null), [b]);
  const row = (label: string, value: string, first = false) => <View style={[s.row, { justifyContent: "space-between", paddingVertical: 9, borderTopWidth: first ? 0 : 1, borderTopColor: C.line }]}><Text style={s.muted}>{label}</Text><Text style={{ fontWeight: "700", color: C.ink }}>{value}</Text></View>;
  return (
    <>
      <Card>
        <Text style={s.muted}>Current balance</Text>
        <Text style={[s.big, { fontSize: 38 }]}>{money(b.balanceCents)}</Text>
        {util != null && <View style={{ marginTop: 8 }}><Bar value={util} tone={util > 30 ? C.warn : C.good} /><Text style={[s.muted, { marginTop: 4 }]}>{util.toFixed(0)}% of {money0(b.limitCents)} limit used{util > 30 ? " · under 30% helps your credit score" : ""}</Text></View>}
        {c.pay && <Pressable onPress={() => WebBrowser.openBrowserAsync(c.pay!.url)} accessibilityRole="link" style={({ pressed }) => [{ marginTop: 14, backgroundColor: C.ink, borderRadius: 14, paddingVertical: 13, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }, pressed && { opacity: 0.85 }]}>
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 16 }}>Pay balance at {c.pay.name}</Text><Ionicons name="open-outline" size={16} color="#fff" />
        </Pressable>}
      </Card>
      <Card>
        {row("Statement balance", money(b.statementCents), true)}
        {row("Minimum payment", money(b.minimumCents))}
        {row("Payment due", b.dueDate ? longDate(b.dueDate) : "—")}
        {row("Autopay", { statement: "Statement balance", minimum: "Minimum", full: "Full balance", off: "Off" }[b.autopay] ?? "Not sure")}
        {row("Card opened", b.openedOn ? longDate(b.openedOn) : "Not set")}
      </Card>
    </>
  );
}
