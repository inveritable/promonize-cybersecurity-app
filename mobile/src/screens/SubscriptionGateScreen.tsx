import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { Screen } from "../components/Screen";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import { formatPrice, PREMIUM_MONTHLY_PRICE } from "../lib/pricing";
import { PREMIUM_TRIAL_DAYS } from "../lib/subscription";
import { layout } from "../theme/layoutTokens";
import { fonts } from "../theme/typography";

const PREMIUM_FEATURES = [
  "Automatic scam monitoring & faster scans",
  "Custom sensitivity controls",
  "Detailed explanations for suspicious activity",
  "Incident recovery tools",
];

export default function SubscriptionGateScreen() {
  const { colors } = useTheme();
  const { signOut } = useAuth();
  const { billingAvailable, purchasePlan, restore } = useSubscription();
  const [busy, setBusy] = useState(false);

  const onStartTrial = async () => {
    setBusy(true);
    try {
      const purchased = await purchasePlan("premium", "monthly");
      if (!purchased) return;
    } catch (error) {
      Alert.alert("Couldn't start trial", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const onRestore = async () => {
    setBusy(true);
    try {
      await restore();
      Alert.alert("Restore complete", "If you had an active subscription, it has been restored.");
    } catch (error) {
      Alert.alert("Restore failed", error instanceof Error ? error.message : "Could not restore purchases.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.hero}>
        <Text style={[styles.title, { color: colors.textPrimary, fontFamily: fonts.bold }]}>Start your free trial</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Promonize requires a subscription. Add your payment method to begin a {PREMIUM_TRIAL_DAYS}-day trial — then{" "}
          {formatPrice(PREMIUM_MONTHLY_PRICE)}/month unless you cancel.
        </Text>
      </View>

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 20 }}>Premium</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
          Full protection for you and your devices
        </Text>

        <View style={styles.priceRow}>
          <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 28 }}>{formatPrice(PREMIUM_MONTHLY_PRICE)}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14 }}>/month after trial</Text>
        </View>
        <Text style={{ color: colors.accentBlue, fontWeight: "700", fontSize: 13 }}>
          {PREMIUM_TRIAL_DAYS}-day free trial · payment method required
        </Text>

        <View style={{ gap: 6, marginTop: 8 }}>
          {PREMIUM_FEATURES.map((feature) => (
            <Text key={feature} style={{ color: colors.textSecondary, fontSize: 14 }}>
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
              opacity: !billingAvailable || busy ? 0.55 : 1,
            },
          ]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>Start {PREMIUM_TRIAL_DAYS}-day free trial</Text>
          )}
        </Pressable>
      </View>

      <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: "center" }}>
        {billingAvailable
          ? "You'll be charged through the App Store or Play Store after the trial ends. Cancel anytime in your store account before day 8 to avoid charges."
          : "In-app purchases require a native build with RevenueCat configured. For local dev, set EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true."}
      </Text>

      {billingAvailable ? (
        <Pressable onPress={() => void onRestore()} disabled={busy} style={[styles.link, { borderColor: colors.border }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700", textAlign: "center" }}>Restore purchases</Text>
        </Pressable>
      ) : null}

      <Pressable onPress={() => void signOut()} style={[styles.link, { borderColor: colors.border }]}>
        <Text style={{ color: colors.textMuted, fontWeight: "600", textAlign: "center" }}>Sign out</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 10, marginBottom: 18 },
  title: { fontSize: 28, letterSpacing: -0.3 },
  subtitle: { fontSize: 15, lineHeight: 22 },
  card: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusCard,
    padding: 18,
    gap: 8,
    marginBottom: 16,
  },
  priceRow: { flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 8 },
  cta: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  link: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 10,
  },
});
