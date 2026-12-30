import { useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { C, R, shadow } from "./theme";

export const money = (cents: number | null | undefined, decimals = cents != null && Math.abs(cents) < 100000 ? 2 : 0) =>
  cents == null ? "—" : `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
export const money0 = (c: number | null | undefined) => money(c, 0);
export const pct = (p: number | null | undefined) => (p == null ? "—" : `${p.toFixed(p % 1 ? 1 : 0)}%`);
export const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}
export function H({ children, sub }: { children: ReactNode; sub?: string }) {
  return <View style={{ marginBottom: 10 }}><Text style={s.h}>{children}</Text>{sub ? <Text style={s.sub}>{sub}</Text> : null}</View>;
}
export function Btn({ title, onPress, kind = "primary", busy, small }: { title: string; onPress: () => void; kind?: "primary" | "secondary"; busy?: boolean; small?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy} style={({ pressed }) => [s.btn, small && s.btnSmall, kind === "primary" ? s.btnPrimary : s.btnSecondary, pressed && { opacity: 0.85 }]}>
      {busy ? <ActivityIndicator color={kind === "primary" ? "#fff" : C.accent} /> : <Text style={[s.btnText, small && { fontSize: 14 }, kind === "secondary" && { color: C.ink }]}>{title}</Text>}
    </Pressable>
  );
}
export function Pill({ text, tone = "good" }: { text: string; tone?: "good" | "warn" | "danger" | "neutral" | "accent" }) {
  const bg = { good: C.goodSoft, warn: C.warnSoft, danger: C.dangerSoft, neutral: C.surface2, accent: C.accentSoft }[tone];
  const fg = { good: C.good, warn: C.warn, danger: C.danger, neutral: C.muted, accent: C.accentDark }[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{text}</Text></View>;
}
export function Bar({ value, tone = C.accent }: { value: number; tone?: string }) {
  return <View style={s.barTrack}><View style={[s.barFill, { width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: tone }]} /></View>;
}
export function Logo({ uri, name, size = 40 }: { uri: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed) return <Image source={{ uri }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: 10, backgroundColor: "#fff" }} accessibilityIgnoresInvertColors />;
  let h = 0; for (const ch of name) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: `hsl(${h},65%,48%)`, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "700" }}>{name.trim().charAt(0).toUpperCase()}</Text></View>;
}
export function CardImage({ uri, name, width = 92 }: { uri: string | null; name: string; width?: number }) {
  const [failed, setFailed] = useState(false);
  const height = width / 1.586;
  if (uri && !failed) return <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="contain" style={{ width, height }} accessibilityLabel={`${name} card`} />;
  return <View style={{ width, height, borderRadius: 10, backgroundColor: C.accent, padding: 6, justifyContent: "flex-end" }}><Text numberOfLines={1} style={{ color: "#fff", fontSize: 10, fontWeight: "700" }}>{name}</Text></View>;
}
export function Loading() { return <View style={{ padding: 40 }}><ActivityIndicator color={C.accent} /></View>; }
export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Card><Text style={{ color: C.danger, fontWeight: "600" }}>{message}</Text><View style={{ height: 10 }} /><Btn small kind="secondary" title="Try again" onPress={onRetry} /></Card>;
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: R.card, padding: 16, borderWidth: 1, borderColor: C.line, ...shadow },
  h: { fontSize: 18, fontWeight: "700", color: C.ink },
  sub: { fontSize: 13, color: C.muted, marginTop: 2 },
  body: { fontSize: 15, color: C.ink },
  muted: { fontSize: 13, color: C.muted },
  big: { fontSize: 44, fontWeight: "800", color: C.ink, letterSpacing: -1 },
  btn: { borderRadius: 14, paddingVertical: 13, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  btnSmall: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12 },
  btnPrimary: { backgroundColor: C.accent },
  btnSecondary: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  pill: { alignSelf: "flex-start", borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontSize: 12, fontWeight: "700" },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: C.surface2, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});
