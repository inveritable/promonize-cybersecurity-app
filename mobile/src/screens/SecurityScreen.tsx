import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import { Pressable, StyleSheet, Text } from "react-native";
import { Screen } from "../components/Screen";
import { SurfaceCard, surfaceStyles } from "../components/SurfaceCard";
import { useTheme } from "../context/ThemeContext";
import { RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type RootNav = NativeStackNavigationProp<RootStackParamList>;

const sections = [
  {
    title: "Defense in depth",
    content:
      "Promonize combines on-device heuristics, optional cloud AI analysis, and Android live-protection hooks. No single layer catches every threat; layers work together to reduce risk before you act.",
  },
  {
    title: "On-device processing",
    content:
      "Where possible, message and link signals are scored on your phone first. Cloud analysis is used for deeper scans when you request them or when live protection escalates ambiguous events.",
  },
  {
    title: "Authentication",
    content:
      "Sign-in is handled by Supabase Auth. Session tokens are stored in secure device storage. Entitlements (what you paid for) are read from the server — clients cannot grant themselves premium access.",
  },
  {
    title: "Permissions",
    content:
      "Live protection features request only the permissions needed for the capability you enable (notifications, SMS, accessibility, etc.). You can revoke any permission in system settings at any time.",
  },
  {
    title: "Data in transit",
    content:
      "API traffic uses HTTPS. Supabase and backend connections require TLS. Do not use Promonize on networks you do not trust for sensitive scans.",
  },
  {
    title: "Reporting issues",
    content:
      "If you believe you found a security vulnerability, email security@promonize.app with steps to reproduce. Do not disclose publicly until we acknowledge receipt.",
  },
];

export default function SecurityScreen() {
  const nav = useNavigation<RootNav>();
  const { colors } = useTheme();

  return (
    <Screen>
      <Pressable onPress={() => nav.goBack()} style={[styles.back, { backgroundColor: colors.bgSecondary }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Back</Text>
      </Pressable>
      <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Security</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>Last updated: July 2026</Text>
      {sections.map((section) => (
        <SurfaceCard key={section.title}>
          <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>{section.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{section.content}</Text>
        </SurfaceCard>
      ))}
      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.accentBlue }]}>Contact</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>security@promonize.app</Text>
      </SurfaceCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", borderRadius: layout.radiusPill, paddingVertical: 10, paddingHorizontal: 16 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
});
