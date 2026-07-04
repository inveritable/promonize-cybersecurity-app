import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { SurfaceCard, surfaceStyles } from "../components/SurfaceCard";
import { useTheme } from "../context/ThemeContext";
import { RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type RootNav = NativeStackNavigationProp<RootStackParamList>;

const sections = [
  {
    title: "Data Collection",
    content:
      "Promonize uses a privacy-first approach. Scan history and preferences are stored on device and are not sold to advertisers.",
  },
  {
    title: "Local Storage",
    content: "Your app settings and history are stored with local device storage so you can clear them anytime.",
  },
  {
    title: "No Tracking Ads",
    content: "We do not include ad tracking SDKs in this mobile rebuild.",
  },
  {
    title: "Your Rights",
    content: "You can clear local history and revoke permissions from your phone settings at any time.",
  },
];

export default function PrivacyScreen() {
  const nav = useNavigation<RootNav>();
  const { colors } = useTheme();

  return (
    <Screen>
      <Pressable onPress={() => nav.goBack()} style={[styles.back, { backgroundColor: colors.bgSecondary }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Back</Text>
      </Pressable>
      <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Privacy Policy</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>Last updated: July 2026</Text>
      {sections.map((section) => (
        <SurfaceCard key={section.title}>
          <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>{section.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{section.content}</Text>
        </SurfaceCard>
      ))}
      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.accentBlue }]}>Contact</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>privacy@promonize.app</Text>
      </SurfaceCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", borderRadius: layout.radiusPill, paddingVertical: 10, paddingHorizontal: 16 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
});
