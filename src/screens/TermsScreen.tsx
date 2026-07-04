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
    title: "Acceptance",
    content:
      "By creating an account or using Promonize, you agree to these Terms of Service. If you do not agree, do not use the app.",
  },
  {
    title: "Service description",
    content:
      "Promonize provides scam-detection tools, AI-assisted analysis, and optional live protection features on supported devices. Results are guidance only — not legal, financial, or security guarantees.",
  },
  {
    title: "Accounts",
    content:
      "You are responsible for your sign-in credentials and for activity under your account. You must provide accurate information and keep your contact details up to date.",
  },
  {
    title: "Subscriptions",
    content:
      "Paid plans, trials, and renewals are processed through the app store or billing provider shown at purchase. Refunds follow the store’s policies. Feature access may change if a subscription lapses.",
  },
  {
    title: "Acceptable use",
    content:
      "Do not misuse the service, attempt to bypass protections, reverse-engineer the app for harmful purposes, or use Promonize to harass others. We may suspend accounts that violate these terms.",
  },
  {
    title: "Disclaimer",
    content:
      "Promonize is provided “as is.” We do not warrant that every scam will be detected or blocked. You remain responsible for decisions you make based on app output.",
  },
  {
    title: "Changes",
    content:
      "We may update these terms. Continued use after changes are posted constitutes acceptance. Material changes will be reflected in the in-app “Last updated” date.",
  },
];

export default function TermsScreen() {
  const nav = useNavigation<RootNav>();
  const { colors } = useTheme();

  return (
    <Screen>
      <Pressable onPress={() => nav.goBack()} style={[styles.back, { backgroundColor: colors.bgSecondary }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Back</Text>
      </Pressable>
      <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Terms of Service</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>Last updated: July 2026</Text>
      {sections.map((section) => (
        <SurfaceCard key={section.title}>
          <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>{section.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{section.content}</Text>
        </SurfaceCard>
      ))}
      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.accentBlue }]}>Contact</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>legal@promonize.app</Text>
      </SurfaceCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", borderRadius: layout.radiusPill, paddingVertical: 10, paddingHorizontal: 16 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
});
