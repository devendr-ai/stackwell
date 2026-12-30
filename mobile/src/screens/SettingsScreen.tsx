import { Linking, ScrollView, Text, View } from "react-native";
import Constants from "expo-constants";
import { API_BASE } from "../config";
import { Btn, Card, H, s } from "../ui";

export function SettingsScreen({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
      <Card><H sub="Signed in to Stackwell">{name || "Your account"}</H><Btn kind="secondary" title="Sign out of this iPhone" onPress={onSignOut} /></Card>
      <Card>
        <H>More in Stackwell</H>
        {[["Card value & renewals", "/card-value"], ["Missed rewards", "/missed-rewards"], ["Benefits and credits", "/benefits"], ["Accounts and bank connections", "/accounts"], ["Notifications", "/notifications"], ["Settings", "/settings"]].map(([l, p]) => (
          <Text key={p} onPress={() => Linking.openURL(`${API_BASE}${p}`)} style={[s.body, { paddingVertical: 10 }]} accessibilityRole="link">{l} ›</Text>
        ))}
      </Card>
      <Card>
        <H>Privacy</H>
        <Text style={s.muted}>Bank sign-ins happen on your bank&apos;s own site inside this app. Stackwell never sees or stores your bank password, and only reads the card offers shown. Your Stackwell sign-in is kept in the iPhone Keychain.</Text>
        <Text onPress={() => Linking.openURL(`${API_BASE}/privacy`)} style={[s.body, { color: "#C8401C", marginTop: 8, fontWeight: "700" }]} accessibilityRole="link">Privacy policy ›</Text>
      </Card>
      <View style={{ alignItems: "center" }}><Text style={s.muted}>Stackwell {Constants.expoConfig?.version ?? ""}</Text></View>
    </ScrollView>
  );
}
