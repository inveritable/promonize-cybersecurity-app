import { useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import { formatPrice, PREMIUM_MONTHLY_PRICE } from "../lib/pricing";
import { PREMIUM_TRIAL_DAYS } from "../lib/subscription";
import { layout } from "../theme/layoutTokens";

const PREMIUM_FEATURES = [
  "Automatic protection & faster scans",
  "Custom sensitivity (Low / Strict)",
  "Detailed scam explanations",
  "Incident recovery tools",
];

type Props = {
  visible: boolean;
  onClose: () => void;
  onPurchased?: () => void;
};

export function PaywallModal({ visible, onClose, onPurchased }: Props) {
  const { colors } = useTheme();
  const { purchasePlan, billingAvailable } = useSubscription();
  const [busy, setBusy] = useState(false);

  const onStartTrial = async () => {
    setBusy(true);
    try {
      const purchased = await purchasePlan("premium", "monthly");
      if (purchased) {
        onPurchased?.();
        onClose();
      }
    } catch (error) {
      Alert.alert("Purchase failed", error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={[styles.card, { borderColor: colors.accentPurple, backgroundColor: colors.cardBg }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            <View style={styles.headerRow}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Premium</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Text style={{ color: colors.textMuted, fontSize: 22, fontWeight: "700" }}>×</Text>
              </Pressable>
            </View>

            <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 20 }}>
              Start with a {PREMIUM_TRIAL_DAYS}-day free trial. Add your payment method now — you'll be charged{" "}
              {formatPrice(PREMIUM_MONTHLY_PRICE)}/month after the trial unless you cancel.
            </Text>

            <View style={[styles.planCard, { borderColor: colors.border, backgroundColor: colors.bgSecondary }]}>
              <View style={styles.priceRow}>
                <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 28 }}>{formatPrice(PREMIUM_MONTHLY_PRICE)}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 14 }}>/month</Text>
              </View>
              <Text style={{ color: colors.accentBlue, fontWeight: "700", fontSize: 13 }}>
                {PREMIUM_TRIAL_DAYS}-day free trial included
              </Text>

              <View style={{ gap: 4, marginTop: 8 }}>
                {PREMIUM_FEATURES.map((feature) => (
                  <Text key={feature} style={{ color: colors.textSecondary, fontSize: 13 }}>
                    • {feature}
                  </Text>
                ))}
              </View>

              <Pressable
                onPress={() => void onStartTrial()}
                disabled={!billingAvailable || busy}
                style={[
                  styles.cta,
                  {
                    backgroundColor: colors.accentBlue,
                    borderColor: colors.accentBlue,
                    opacity: !billingAvailable || busy ? 0.5 : 1,
                  },
                ]}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
                    Start {PREMIUM_TRIAL_DAYS}-day free trial
                  </Text>
                )}
              </Pressable>
            </View>

            <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16, textAlign: "center" }}>
              {billingAvailable
                ? "Billed securely through the App Store / Play Store. Cancel anytime before the trial ends to avoid charges."
                : "Purchases require a native build with RevenueCat configured."}
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 18 },
  card: {
    borderWidth: layout.cardBorderStrong,
    borderRadius: layout.radiusCard,
    padding: 18,
    maxHeight: "88%",
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 22, fontWeight: "800" },
  planCard: { borderWidth: layout.cardBorder, borderRadius: layout.radiusCard, padding: 14, gap: 6 },
  priceRow: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 2 },
  cta: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
});
