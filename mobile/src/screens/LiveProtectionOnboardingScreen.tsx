import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";
import { setLiveProtectionWelcomePending } from "../lib/liveDetections";
import { requestShieldPermissions } from "../lib/phoneShield";
import { loadSettings, saveSettings } from "../lib/settings";
import type { RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";
import type { ThemeColors } from "../theme/palette";

type Nav = NativeStackNavigationProp<RootStackParamList, "LiveProtectionOnboarding">;

const IS_ANDROID = Platform.OS === "android";

export default function LiveProtectionOnboardingScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [notifRequested, setNotifRequested] = useState(false);
  const [shieldRequested, setShieldRequested] = useState(false);
  const [clipboardOptIn, setClipboardOptIn] = useState(false);
  const shieldScale = useRef(new Animated.Value(0.7)).current;
  const shieldOpacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    void loadSettings().then((s) => {
      setClipboardOptIn(s.monitorClipboard || s.personalizedInsights);
    });
  }, []);

  const runShieldAnim = useCallback(() => {
    shieldScale.setValue(0.75);
    shieldOpacity.setValue(0.4);
    Animated.parallel([
      Animated.spring(shieldScale, { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }),
      Animated.timing(shieldOpacity, { toValue: 1, duration: 500, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
    ]).start();
  }, [shieldOpacity, shieldScale]);

  useEffect(() => {
    if (step === 3) {
      runShieldAnim();
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        /* optional */
      }
    }
  }, [runShieldAnim, step]);

  const requestNotifications = async () => {
    try {
      const cur = await Notifications.getPermissionsAsync();
      if (cur.status === "granted") {
        setNotifRequested(true);
        return;
      }
      const next = await Notifications.requestPermissionsAsync();
      setNotifRequested(next.status === "granted");
      if (next.status !== "granted") {
        Alert.alert(
          "Notifications",
          "Without notifications, you may miss real-time scam alerts. You can enable them later in system settings.",
          [{ text: "OK" }],
        );
      }
    } catch {
      Alert.alert("Notifications", "Could not request notifications on this build.");
    }
  };

  const requestMessagesPermission = async () => {
    if (!IS_ANDROID) {
      Alert.alert(
        "Messages",
        "On iPhone, Promonize alerts you through notifications when you use manual scan and Assistant. Full SMS filtering requires the Android app.",
      );
      setShieldRequested(true);
      return;
    }
    try {
      await requestShieldPermissions();
      setShieldRequested(true);
    } catch {
      Alert.alert("Permissions", "Something went wrong. You can grant SMS and call access later in Settings.");
    }
  };

  const openSystemSettings = () => {
    Linking.openSettings().catch(() => {
      Alert.alert("Settings", "Open system settings and find Promonize to enable the permission.");
    });
  };

  const finishActivation = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const current = await loadSettings();
      await saveSettings({
        ...current,
        liveProtectionEnabled: true,
        proactiveAlerts: true,
        monitorMessages: true,
        monitorClipboard: clipboardOptIn,
        clipboardAutoScanAuthorized: clipboardOptIn,
        personalizedInsights: clipboardOptIn || current.personalizedInsights,
      });
      if (IS_ANDROID) {
        try {
          await requestShieldPermissions();
        } catch {
          /* best-effort */
        }
      }
      try {
        const perm = await Notifications.getPermissionsAsync();
        if (perm.status !== "granted") {
          await Notifications.requestPermissionsAsync();
        }
      } catch {
        /* Expo Go may omit module */
      }
      await setLiveProtectionWelcomePending();
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        /* optional */
      }
      navigation.goBack();
    } finally {
      setSaving(false);
    }
  };

  const heroColor = colors.riskLow;

  return (
    <View style={[styles.root, { paddingTop: Math.max(insets.top, 12), backgroundColor: colors.bg }]}>
      {step < 3 ? (
        <View style={styles.progress}>
          <Text style={[styles.progressText, { color: colors.textMuted }]}>
            Step {step} of 3
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: colors.bgSecondary }]}>
            <View style={[styles.progressFill, { width: `${(step / 3) * 100}%`, backgroundColor: colors.accentBlue }]} />
          </View>
        </View>
      ) : null}

      {step === 1 ? (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={[styles.headline, { color: colors.textPrimary }]}>To protect you, Promonize needs access.</Text>
          <View style={[styles.bulletBlock, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
            <Bullet colors={colors} text="Notifications: scam alerts and urgent warning prompts." />
            <Bullet colors={colors} text="Accessibility and overlay: warnings before risky taps." />
          </View>
          <Text style={[styles.microcopy, { color: colors.textSecondary }]}>
            Transparent setup: we explain why each permission matters and what we never do.
          </Text>
          <Pressable
            onPress={() => setStep(2)}
            style={[styles.primaryBtn, { backgroundColor: colors.accentBlue }]}
            accessibilityRole="button"
            accessibilityLabel="Continue to permissions"
          >
            <Text style={styles.primaryBtnText}>Continue</Text>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </Pressable>
        </ScrollView>
      ) : null}

      {step === 2 ? (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={[styles.headline, { color: colors.textPrimary }]}>Permission setup</Text>
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>
            Enable only what you want. Each permission card explains value and boundaries.
          </Text>

          <PermissionCard
            colors={colors}
            icon="notifications-outline"
            title="Notifications"
            why="Scam alerts and urgent warnings when something looks risky."
            never="We never share your private notification content with others."
            actionLabel={notifRequested ? "Requested ✓" : "Allow notifications"}
            actionDisabled={notifRequested}
            onAction={() => void requestNotifications()}
          />

          <PermissionCard
            colors={colors}
            icon="chatbubble-ellipses-outline"
            title="Messages & calls (Android)"
            why={
              IS_ANDROID
                ? "On-device screening for suspicious SMS and call patterns before you act."
                : "iOS limits silent cross-app monitoring. Use Share-to-Promonize, Assistant, and clipboard check for equivalent guided protection."
            }
            never="We do not read passwords or messages outside protection checks."
            actionLabel={shieldRequested ? "Requested ✓" : IS_ANDROID ? "Allow message access" : "Got it"}
            onAction={() => void requestMessagesPermission()}
          />

          <PermissionCard
            colors={colors}
            icon="clipboard-outline"
            title="Clipboard tips"
            why="Warns when a copied link looks risky before you open it."
            never="Nothing is sent until you choose to analyze."
            actionLabel={clipboardOptIn ? "Granted once ✓" : "Grant once"}
            actionDisabled={clipboardOptIn}
            onAction={() => setClipboardOptIn(true)}
          />

          {IS_ANDROID ? (
            <>
              <PermissionCard
                colors={colors}
                icon="layers-outline"
                title="Draw over other apps"
                why="Displays a warning before risky links or actions."
                never="Only used for safety prompts, never for ad overlays."
                actionLabel="Open system settings"
                onAction={openSystemSettings}
              />
              <PermissionCard
                colors={colors}
                icon="phone-portrait-outline"
                title="Accessibility"
                why="Allows pre-tap protection for risky links and impersonation prompts."
                never="We do not store typed passwords or full screen history."
                actionLabel="Open accessibility settings"
                onAction={openSystemSettings}
              />
            </>
          ) : null}

          <Pressable
            onPress={() => setStep(3)}
            style={[styles.primaryBtn, { backgroundColor: colors.accentBlue, marginTop: 8 }]}
            accessibilityRole="button"
            accessibilityLabel="Continue to confirmation"
          >
            <Text style={styles.primaryBtnText}>Continue</Text>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </Pressable>
        </ScrollView>
      ) : null}

      {step === 3 ? (
        <View style={[styles.confirmWrap, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Animated.View style={{ transform: [{ scale: shieldScale }], opacity: shieldOpacity }}>
            <View style={[styles.bigShield, { borderColor: `${heroColor}55`, backgroundColor: colors.bgSecondary }]}>
              <Ionicons name="shield-checkmark" size={72} color={heroColor} />
            </View>
          </Animated.View>
          <Text style={[styles.confirmTitle, { color: colors.textPrimary }]}>Promonize is active in real time</Text>
          <Text style={[styles.confirmSub, { color: colors.textSecondary }]}>
            You now get pre-action warnings, scam signal checks, and real-time alerts on your home feed when something looks risky.
          </Text>

          <View style={[styles.whatCard, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
            <Text style={[styles.whatTitle, { color: colors.textMuted }]}>What happens now (and what you can unlock)</Text>
            <WhatRow colors={colors} icon="mail-outline" text="Suspicious texts surface a calm heads-up before you reply." />
            <WhatRow colors={colors} icon="link-outline" text="Risky links get an on-screen warning before they open." />
            <WhatRow colors={colors} icon="hardware-chip-outline" text="On-device checks classify threats instantly." />
          </View>

          <Pressable
            onPress={() => void finishActivation()}
            disabled={saving}
            style={[styles.primaryBtn, { backgroundColor: colors.accentBlue, opacity: saving ? 0.7 : 1 }]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.primaryBtnText}>Open dashboard</Text>
                <Ionicons name="home-outline" size={20} color="#fff" />
              </>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Bullet({ colors, text }: { colors: { textPrimary: string }; text: string }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={{ color: colors.textPrimary, fontSize: 22, lineHeight: 24 }}>•</Text>
      <Text style={[styles.bulletText, { color: colors.textPrimary }]}>{text}</Text>
    </View>
  );
}

function PermissionCard({
  colors,
  icon,
  title,
  why,
  never,
  actionLabel,
  onAction,
  actionDisabled,
}: {
  colors: ThemeColors;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  why: string;
  never?: string;
  actionLabel: string;
  onAction: () => void;
  actionDisabled?: boolean;
}) {
  return (
    <View style={[styles.permCard, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <View style={[styles.permIcon, { backgroundColor: colors.bgSecondary }]}>
          <Ionicons name={icon} size={22} color={colors.accentBlue} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.permTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.permWhy, { color: colors.textSecondary }]}>{why}</Text>
          {never ? <Text style={[styles.permNever, { color: colors.textMuted }]}>What we never do: {never}</Text> : null}
          <Pressable
            onPress={onAction}
            disabled={actionDisabled}
            style={[styles.permBtn, { borderColor: colors.accentBlue, opacity: actionDisabled ? 0.45 : 1 }]}
          >
            <Text style={[styles.permBtnText, { color: colors.accentBlue }]}>{actionLabel}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function WhatRow({
  colors,
  icon,
  text,
}: {
  colors: ThemeColors;
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}) {
  return (
    <View style={styles.whatRow}>
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
      <Text style={[styles.whatText, { color: colors.textSecondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  progress: { marginBottom: 16 },
  progressText: { fontSize: 12, fontWeight: "600", marginBottom: 8 },
  progressTrack: { height: 4, borderRadius: 99, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 99 },
  scroll: { paddingBottom: 32, gap: 14 },
  headline: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5, marginBottom: 4 },
  subhead: { fontSize: 15, lineHeight: 22, marginBottom: 8 },
  bulletBlock: {
    borderRadius: layout.radiusCard,
    borderWidth: layout.cardBorder,
    padding: 16,
    gap: 12,
  },
  bulletRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  bulletText: { flex: 1, fontSize: 16, lineHeight: 24, fontWeight: "500" },
  microcopy: { fontSize: 14, lineHeight: 21 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 24,
    borderRadius: layout.radiusPill,
    marginTop: 8,
  },
  primaryBtnText: { color: "#fff", fontSize: 17, fontWeight: "700" },
  permCard: {
    borderRadius: layout.radiusCard,
    borderWidth: layout.cardBorder,
    padding: 14,
  },
  permIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  permTitle: { fontSize: 16, fontWeight: "700" },
  permWhy: { fontSize: 14, lineHeight: 21, marginTop: 4 },
  permNever: { fontSize: 12, lineHeight: 18, marginTop: 6, fontStyle: "italic" },
  permBtn: {
    alignSelf: "flex-start",
    marginTop: 12,
    borderWidth: layout.cardBorderStrong,
    borderRadius: layout.radiusInner,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  permBtnText: { fontWeight: "700", fontSize: 14 },
  confirmWrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  bigShield: {
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmTitle: { fontSize: 22, fontWeight: "800", textAlign: "center", marginTop: 8 },
  confirmSub: { fontSize: 15, lineHeight: 22, textAlign: "center", paddingHorizontal: 12 },
  whatCard: {
    alignSelf: "stretch",
    borderRadius: layout.radiusCard,
    borderWidth: layout.cardBorder,
    padding: 14,
    gap: 10,
    marginTop: 8,
  },
  whatTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  whatRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  whatText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
