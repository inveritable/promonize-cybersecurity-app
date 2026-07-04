import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { useTheme } from "../context/ThemeContext";

type ScamType = {
  id: string;
  title: string;
  description: string;
  examples: string[];
  tips: string[];
};

const scamTypes: ScamType[] = [
  {
    id: "phishing",
    title: "Phishing Emails",
    description: "Fraudulent emails that imitate legitimate companies to steal personal information.",
    examples: ["Urgent account verification requests", "Fake shipping notifications", "Prize winnings"],
    tips: ["Check sender address carefully", "Do not click suspicious links", "Verify with official channels"],
  },
  {
    id: "sms",
    title: "SMS/Text Scams",
    description: "Fraudulent text messages that push you to reveal info or click malicious links.",
    examples: ["Package delivery alerts", "Bank security notices", "Tax refund messages"],
    tips: ["Avoid unexpected links", "Block suspicious numbers", "Never share verification codes"],
  },
  {
    id: "phone",
    title: "Phone Scams",
    description: "Scammers impersonate trusted organizations to pressure victims into urgent actions.",
    examples: ["Tax authority threats", "Tech support scams", "Grandparent emergencies"],
    tips: ["Do not share data over calls", "Hang up and call official numbers", "Ignore pressure tactics"],
  },
];

export default function EducationScreen() {
  const { colors } = useTheme();
  const [selectedScam, setSelectedScam] = useState<ScamType | null>(null);

  return (
    <Screen>
      <Text style={[styles.title, { color: colors.textPrimary }]}>Stay Informed</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>Learn common scam patterns and safe response habits.</Text>
      {scamTypes.map((scam) => (
        <Pressable key={scam.id} onPress={() => setSelectedScam(scam)} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{scam.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{scam.description}</Text>
        </Pressable>
      ))}
      <View style={[styles.card, { borderColor: colors.riskLow, backgroundColor: colors.cardBg }]}>
        <Text style={[styles.sectionTitle, { color: colors.riskLow }]}>General Safety Tips</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>• Never share passwords or verification codes.</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>• Verify urgent requests through trusted channels.</Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>• Keep software updated and use 2FA.</Text>
      </View>

      <Modal visible={!!selectedScam} transparent animationType="slide" onRequestClose={() => setSelectedScam(null)}>
        <View style={styles.modalScrim}>
          <View style={[styles.modalBody, { backgroundColor: colors.bg }]}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{selectedScam?.title}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{selectedScam?.description}</Text>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Examples</Text>
            {selectedScam?.examples.map((example) => (
              <Text key={example} style={[styles.body, { color: colors.textSecondary }]}>
                • {example}
              </Text>
            ))}
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>How to protect yourself</Text>
            {selectedScam?.tips.map((tip) => (
              <Text key={tip} style={[styles.body, { color: colors.textSecondary }]}>
                • {tip}
              </Text>
            ))}
            <Pressable onPress={() => setSelectedScam(null)} style={[styles.close, { backgroundColor: colors.accentBlue }]}>
              <Text style={{ color: "#fff", fontWeight: "700" }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: "800" },
  sectionTitle: { fontSize: 20, fontWeight: "800" },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
  card: { borderRadius: 18, borderWidth: 2, padding: 14, gap: 6 },
  modalScrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" },
  modalBody: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, gap: 8, maxHeight: "88%" },
  close: { borderRadius: 12, paddingVertical: 10, alignItems: "center", marginTop: 8 },
});
