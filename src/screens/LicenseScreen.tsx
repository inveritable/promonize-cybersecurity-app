import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { useTheme } from "../context/ThemeContext";
import { RootStackParamList } from "../navigation/types";

type RootNav = NativeStackNavigationProp<RootStackParamList>;

const allowed = [
  "Use Promonize for personal scam detection",
  "Share Promonize with friends and family",
  "Use the app on multiple devices",
  "Provide product feedback",
];

const notAllowed = [
  "Claim Promonize as your own work",
  "Use branding without permission",
  "Resell this app without authorization",
];

export default function LicenseScreen() {
  const nav = useNavigation<RootNav>();
  const { colors } = useTheme();
  return (
    <Screen>
      <Pressable onPress={() => nav.goBack()} style={[styles.back, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Back</Text>
      </Pressable>
      <Text style={[styles.title, { color: colors.textPrimary }]}>Terms & License</Text>
      <View style={[styles.card, { borderColor: colors.accentBlue, backgroundColor: colors.cardBg }]}>
        <Text style={[styles.sectionTitle, { color: colors.accentBlue }]}>MIT License</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>Free and open-source software.</Text>
      </View>
      <View style={[styles.card, { borderColor: colors.riskLow, backgroundColor: colors.cardBg }]}>
        <Text style={[styles.sectionTitle, { color: colors.riskLow }]}>You can</Text>
        {allowed.map((item) => (
          <Text key={item} style={[styles.body, { color: colors.textPrimary }]}>
            • {item}
          </Text>
        ))}
      </View>
      <View style={[styles.card, { borderColor: colors.riskHigh, backgroundColor: colors.cardBg }]}>
        <Text style={[styles.sectionTitle, { color: colors.riskHigh }]}>You cannot</Text>
        {notAllowed.map((item) => (
          <Text key={item} style={[styles.body, { color: colors.textPrimary }]}>
            • {item}
          </Text>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", borderRadius: 12, borderWidth: 2, paddingVertical: 8, paddingHorizontal: 12 },
  title: { fontSize: 30, fontWeight: "800" },
  sectionTitle: { fontSize: 20, fontWeight: "800" },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
  card: { borderRadius: 18, borderWidth: 2, padding: 14, gap: 8 },
});
