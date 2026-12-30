import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api } from "../api";
import type { Answer, CategoryBest, Suggestion } from "../types";
import { Card, CardImage, ErrorBox, H, Loading, Logo, money, pct, Pill, s } from "../ui";
import { C } from "../theme";
import { useData } from "../useData";

export function BestScreen({ focusSearch }: { focusSearch: number }) {
  const cats = useData<CategoryBest[]>("/api/mobile/categories");
  const [q, setQ] = useState("");
  const [sugs, setSugs] = useState<Suggestion[]>([]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<CategoryBest | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const seq = useRef(0);

  useEffect(() => { if (focusSearch) setTimeout(() => input.current?.focus(), 250); }, [focusSearch]);
  useEffect(() => {
    if (!q.trim()) { setSugs([]); setAnswer(null); return; }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await api<{ suggestions: Suggestion[]; answer: Answer | null }>(`/api/mobile/best?q=${encodeURIComponent(q)}`); if (n === seq.current) { setSugs(r.suggestions); setAnswer(r.answer); } }
      catch { /* keep last */ } finally { if (n === seq.current) setBusy(false); }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const pick = async (sg: Suggestion) => {
    const n = ++seq.current;
    setBusy(true); setSugs([]);
    try { const r = await api<{ answer: Answer | null }>(`/api/mobile/best?q=${encodeURIComponent(sg.label)}&kind=${sg.kind}&id=${sg.id}`); if (n === seq.current) setAnswer(r.answer); } finally { if (n === seq.current) setBusy(false); }
  };
  const best = answer?.cards[0];

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={cats.refreshing} onRefresh={cats.reload} tintColor={C.accent} />}>
      <View style={[s.row, { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14 }]}>
        <Text>🔍</Text>
        <TextInput ref={input} value={q} onChangeText={setQ} placeholder="Store or category, e.g. Whole Foods" placeholderTextColor={C.muted} autoCorrect={false} returnKeyType="search" accessibilityLabel="Store or category" style={{ flex: 1, paddingVertical: 14, fontSize: 16, color: C.ink }} />
        {busy && <ActivityIndicator color={C.accent} />}
      </View>
      {sugs.length > 0 && (
        <Card style={{ padding: 6 }}>{sugs.map((sg) => (
          <Pressable key={sg.kind + sg.id} onPress={() => { setQ(sg.label); void pick(sg); }} style={[s.row, { padding: 10 }]} accessibilityRole="button">
            <Logo uri={sg.logo} name={sg.label} size={32} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: "600", color: C.ink }}>{sg.label}</Text><Text style={s.muted}>{sg.sub}</Text></View>
          </Pressable>))}
        </Card>
      )}
      {best && answer && (
        <Card style={{ borderColor: C.accent, borderWidth: 2 }}>
          <Text style={[s.muted, { fontWeight: "700", letterSpacing: 0.5 }]}>BEST CARD FOR {answer.where.toUpperCase()}</Text>
          <View style={[s.row, { marginTop: 10 }]}>
            <CardImage uri={best.image} name={best.name} width={120} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: "800", color: C.ink }} numberOfLines={2}>{best.name}</Text>
              <Text style={{ fontSize: 30, fontWeight: "800", color: C.good }}>{best.rateLabel}</Text>
              <Text style={s.muted}>{best.effectivePct.toFixed(1)}% back · {money(best.valueCents)} on $100</Text>
            </View>
          </View>
          <Text style={[s.muted, { marginTop: 8 }]}>Earns on {best.ruleLabel}</Text>
          {answer.basisNote ? <Text style={[s.muted, { marginTop: 6, color: C.accentDark }]}>{answer.basisNote}</Text> : null}
          {answer.guessed && <Text style={[s.muted, { color: C.warn, marginTop: 6 }]}>We don&apos;t recognize “{answer.query}”, so this uses the Everything else category.</Text>}
          {answer.offers.length > 0 && (
            <View style={{ marginTop: 10, backgroundColor: C.goodSoft, borderRadius: 12, padding: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: "800", color: C.good, letterSpacing: 0.5 }}>OFFERS AT {answer.where.toUpperCase()}</Text>
              {answer.offers.map((o, i) => <Text key={i} style={{ marginTop: 4, color: C.ink }}><Text style={{ fontWeight: "800", color: C.good }}>{o.reward}</Text> · {o.cards.map((c) => `${c.name}${c.added ? " (added)" : ""}`).join(", ")}</Text>)}
            </View>
          )}
          {answer.cards.slice(1).map((c, i) => <Text key={c.cardId} style={[s.muted, { marginTop: 6 }]}>{i + 2}. {c.name} · {c.rateLabel} · {money(c.valueCents)}</Text>)}
        </Card>
      )}

      <H>By category</H>
      {!cats.data ? (cats.error ? <ErrorBox message={cats.error} onRetry={cats.reload} /> : <Loading />) : cats.data.map((c) => {
        const top = c.ranked[0];
        return (
          <Pressable key={c.category} onPress={() => setOpen(c)} accessibilityRole="button">
            <Card style={[s.row, { padding: 14 }]}>
              <View style={{ flex: 1 }}><Text style={{ fontSize: 17, fontWeight: "700", color: C.ink }}>{c.label}</Text>{top ? <View style={[s.row, { marginTop: 4, gap: 6 }]}><Pill text={pct(top.ratePct)} /><Text style={s.muted} numberOfLines={1}>{top.name}</Text></View> : <Text style={s.muted}>No active card</Text>}</View>
              {top && <CardImage uri={top.image} name={top.name} width={84} />}
            </Card>
          </Pressable>
        );
      })}

      <Modal visible={!!open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(null)}>
        <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}><Text style={{ fontSize: 22, fontWeight: "800", color: C.ink }}>{open?.label}</Text><Pressable onPress={() => setOpen(null)} accessibilityLabel="Close"><Text style={{ fontSize: 16, color: C.accentDark, fontWeight: "700" }}>Done</Text></Pressable></View>
          {open?.ranked.map((r, i) => (
            <Card key={r.name} style={i === 0 ? { borderColor: C.accent, borderWidth: 2 } : undefined}>
              <View style={s.row}><CardImage uri={r.image} name={r.name} width={96} /><View style={{ flex: 1 }}><Text style={s.muted} numberOfLines={1}>{r.rule}</Text><Text style={{ fontSize: 17, fontWeight: "800", color: C.ink }} numberOfLines={2}>{r.name}</Text>{r.last4 ? <Text style={s.muted}>{r.last4}</Text> : null}</View></View>
              <View style={{ flexDirection: "row", marginTop: 12, backgroundColor: C.surface2, borderRadius: 12, padding: 10 }}>
                {[["Rate", r.cash ? `${r.multiplier}%` : `${r.multiplier}x`], ["Point value", r.cash ? "cash" : `${r.cpp}¢`], ["Back", pct(r.ratePct)]].map(([l, v], j) => (
                  <View key={l} style={{ flex: 1 }}><Text style={s.muted}>{l}</Text><Text style={{ fontSize: 18, fontWeight: "800", color: j === 2 ? C.good : C.ink }}>{v}</Text></View>
                ))}
              </View>
            </Card>
          ))}
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}
