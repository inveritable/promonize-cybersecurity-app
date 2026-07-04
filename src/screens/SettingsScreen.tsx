import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { PaywallModal } from "../components/PaywallModal";
import { Screen } from "../components/Screen";
import { surfaceCardStyles, surfaceStyles } from "../components/SurfaceCard";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import { useAppResumed } from "../hooks/useAppResumed";
import {
  fetchShieldStatus,
  getShieldPermissions,
  requestShieldPermissions,
  setThresholdOffset,
  type ShieldPermissionState,
  type ShieldStatus,
} from "../lib/phoneShield";
import {
  isNativePhoneShieldAvailable,
  nativeFlushQueue,
  nativeGetProtectionState,
  nativeGetQueueDepth,
  nativeOpenAccessibilitySettings,
  nativeOpenNotificationListenerSettings,
  nativeOpenOverlayPermissionSettings,
  nativeRequestCallScreeningRole,
  nativeSetNotificationListenerEnabled,
  nativeStartForegroundProtection,
  nativeStopForegroundProtection,
  type NativeProtectionState,
} from "../lib/phoneShieldNative";
import { summarizeTelemetry, type TelemetrySnapshot } from "../lib/shieldTelemetry";
import {
  platformCapabilityMatrix,
  platformCoverageHeadline,
  type PlatformCapability,
} from "../lib/platformCapabilities";
import { openLocalReview } from "../lib/shareExtension";
import { defaultSettings, loadSettings, ProtectionSettings, saveSettings } from "../lib/settings";
import { formatPrice, PREMIUM_MONTHLY_PRICE } from "../lib/pricing";
import { layout } from "../theme/layoutTokens";
import { PREMIUM_TRIAL_DAYS, subscriptionStatusLabel } from "../lib/subscription";
import { RootStackParamList } from "../navigation/types";

type RootNav = NativeStackNavigationProp<RootStackParamList>;

export default function SettingsScreen() {
  const nav = useNavigation<RootNav>();
  const { colors } = useTheme();
  const { user, signOut } = useAuth();
  const {
    subscription,
    paid,
    hasAccess,
    isTrialing,
    canCustomizeSensitivity,
    canUseFamilyMode,
    canUseIncidentProtection,
    billingAvailable,
    refresh: refreshSubscription,
    restore,
    setIncidentProtection,
  } = useSubscription();
  const [settings, setSettings] = useState<ProtectionSettings>(defaultSettings);
  const [shieldPermissions, setShieldPermissions] = useState<ShieldPermissionState>({
    sms: false,
    calls: false,
    notifications: false,
  });
  const [shieldStatus, setShieldStatus] = useState<ShieldStatus | null>(null);
  const [shieldLoading, setShieldLoading] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [nativeShieldState, setNativeShieldState] = useState<NativeProtectionState | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [nativeQueueDepth, setNativeQueueDepth] = useState<number | null>(null);
  const sensitivityAnim = useRef(new Animated.Value(0)).current;
  const premiumFill = useRef(new Animated.Value(0.35)).current;

  const refreshShield = useCallback(async () => {
    try {
      const [permissions, status, native, telem, queueDepth] = await Promise.all([
        getShieldPermissions(),
        fetchShieldStatus(),
        nativeGetProtectionState(),
        summarizeTelemetry(),
        nativeGetQueueDepth(),
      ]);
      setShieldPermissions(permissions);
      setShieldStatus(status);
      setNativeShieldState(native);
      setTelemetry(telem);
      setNativeQueueDepth(queueDepth);
    } catch {
      // Shield status is best-effort; avoid noisy LogBox in dev on transient network failures.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const s = await loadSettings();
        setSettings(s);
      })();
      void refreshSubscription();
      void refreshShield();
    }, [refreshSubscription, refreshShield]),
  );

  useAppResumed(refreshShield);

  // Reconcile gated settings whenever the (server-authoritative) entitlement changes.
  useEffect(() => {
    setSettings((s) => {
      let next = { ...s };
      if (!canCustomizeSensitivity && next.sensitivity !== 65) next = { ...next, sensitivity: 65 };
      if (!canUseFamilyMode && next.familyMode) next = { ...next, familyMode: false };
      if (!paid && next.scamExplanations) next = { ...next, scamExplanations: false };
      if (JSON.stringify(next) === JSON.stringify(s)) return s;
      void saveSettings(next);
      return next;
    });
  }, [canCustomizeSensitivity, canUseFamilyMode, paid]);

  const updateSettings = (patch: Partial<ProtectionSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      void saveSettings(next);
      if (Object.prototype.hasOwnProperty.call(patch, "thresholdOffset")) {
        setThresholdOffset(next.thresholdOffset);
      }
      return next;
    });
  };

  const grantShieldPermissions = async () => {
    setShieldLoading(true);
    try {
      const granted = await requestShieldPermissions();
      setShieldPermissions(granted);
      await refreshShield();
    } finally {
      setShieldLoading(false);
    }
  };

  useEffect(() => {
    Animated.spring(sensitivityAnim, {
      toValue: settings.sensitivity / 100,
      useNativeDriver: false,
      friction: 8,
      tension: 70,
    }).start();
  }, [settings.sensitivity, sensitivityAnim]);

  useEffect(() => {
    Animated.timing(premiumFill, {
      toValue: hasAccess ? 1 : 0.2,
      duration: 420,
      useNativeDriver: false,
    }).start();
  }, [hasAccess, premiumFill]);

  const openPaywall = () => setPaywallVisible(true);

  const onPaywallPurchased = () => {
    void refreshSubscription();
  };

  const onRestorePurchases = async () => {
    try {
      await restore();
      Alert.alert("Restore complete", "Any previous purchases tied to your store account have been restored.");
    } catch (error) {
      Alert.alert("Restore failed", error instanceof Error ? error.message : "Could not restore purchases right now.");
    }
  };

  const toggleIncident = async (on: boolean) => {
    if (!canUseIncidentProtection) {
      Alert.alert("Incident Protection", "Upgrade to Premium or Family to add recovery tools.");
      return;
    }
    await setIncidentProtection(on);
  };

  const sensitivityColor = settings.sensitivity < 45 ? colors.riskLow : settings.sensitivity < 80 ? colors.riskMedium : colors.riskHigh;

  return (
    <Screen>
      <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Settings</Text>
      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Protection</Text>
        <View style={styles.row}>
          <Text style={{ color: colors.textSecondary, flex: 1 }}>Live protection</Text>
          <Switch
            value={settings.liveProtectionEnabled}
            onValueChange={(checked) => {
              if (checked) {
                nav.navigate("LiveProtectionOnboarding");
              } else {
                updateSettings({ liveProtectionEnabled: false });
              }
            }}
          />
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          Real-time monitoring with subtle banners — not silent background-only mode.
        </Text>
        <Pressable onPress={() => nav.navigate("LiveProtectionOnboarding")} style={[styles.link, { borderColor: colors.border }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Review permission setup</Text>
        </Pressable>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary, marginTop: 8 }]}>What to monitor</Text>
        <MonitorToggleRow
          title="Messages"
          subtitle="SMS-style scam screening when native shield is available."
          checked={settings.monitorMessages}
          onCheckedChange={(checked) => updateSettings({ monitorMessages: checked })}
          colors={colors}
        />
        <MonitorToggleRow
          title="Links"
          subtitle="Intercept and analyze risky URLs before they open."
          checked={settings.scanLinks}
          onCheckedChange={(checked) => updateSettings({ scanLinks: checked })}
          colors={colors}
        />
        <MonitorToggleRow
          title="Clipboard"
          subtitle={
            settings.clipboardAutoScanAuthorized
              ? "Granted once: copied links can be scanned automatically."
              : "Quiet heads-up when you copy a suspicious link."
          }
          checked={settings.monitorClipboard}
          onCheckedChange={(checked) =>
            updateSettings({
              monitorClipboard: checked,
              ...(checked ? { personalizedInsights: true } : {}),
            })
          }
          colors={colors}
        />
        <Text style={{ color: colors.textSecondary }}>
          Sensitivity{!canCustomizeSensitivity ? " — upgrade for custom control." : ""}
        </Text>
        <View style={styles.segmentRow}>
          {[35, 65, 90].map((value, index) => (
            <Pressable
              key={value}
              onPress={() => {
                if (!canCustomizeSensitivity && value !== 65) {
                  Alert.alert("Premium control", "Custom sensitivity (Low / Strict) is included with Premium or Family.");
                  return;
                }
                updateSettings({ sensitivity: value });
              }}
              style={[
                styles.segmentBtn,
                {
                  opacity: !canCustomizeSensitivity && value !== 65 ? 0.45 : 1,
                  borderColor: settings.sensitivity === value ? colors.accentBlue : colors.border,
                  backgroundColor: settings.sensitivity === value ? colors.accentBlue : colors.bgSecondary,
                },
              ]}
            >
              <Text style={{ color: settings.sensitivity === value ? "#fff" : colors.textPrimary, fontWeight: "700" }}>
                {index === 0 ? "Low" : index === 1 ? "Balanced" : "Strict"}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={[styles.sensitivityTrack, { borderColor: colors.border, backgroundColor: colors.bgSecondary }]}>
          <Animated.View
            style={[
              styles.sensitivityFill,
              {
                backgroundColor: sensitivityColor,
                width: sensitivityAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
              },
            ]}
          />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Assistant</Text>
        <Text style={{ color: colors.textSecondary, marginBottom: 4 }}>
          Response style{!paid ? " — Detailed answers need Premium or Family." : ""}
        </Text>
        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => updateSettings({ scamExplanations: false })}
            style={[styles.segmentBtn, { borderColor: colors.border, backgroundColor: settings.scamExplanations ? colors.bgSecondary : colors.accentBlue }]}
          >
            <Text style={{ color: settings.scamExplanations ? colors.textPrimary : "#fff", fontWeight: "700" }}>Simple</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (!paid) {
                Alert.alert("Upgrade for depth", "Premium unlocks full “why this is a scam” breakdowns and longer guidance.");
                return;
              }
              updateSettings({ scamExplanations: true });
            }}
            style={[
              styles.segmentBtn,
              {
                opacity: paid ? 1 : 0.45,
                borderColor: colors.border,
                backgroundColor: settings.scamExplanations ? colors.accentBlue : colors.bgSecondary,
              },
            ]}
          >
            <Text style={{ color: settings.scamExplanations ? "#fff" : colors.textPrimary, fontWeight: "700" }}>Detailed</Text>
          </Pressable>
        </View>
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Personalization</Text>
        <Text style={{ color: colors.textSecondary, marginBottom: 8, fontSize: 13, lineHeight: 19 }}>
          Optional: when you return to Home, Promonize may offer to scan copied text or links. Nothing is analyzed until you
          confirm. Helps us prepare calmer, on-device insights later.
        </Text>
        <SettingToggle
          title="Remember clipboard consent (scan without asking each time)"
          checked={settings.clipboardAutoScanAuthorized}
          onCheckedChange={(checked) => updateSettings({ clipboardAutoScanAuthorized: checked })}
        />
        <SettingToggle
          title="Personalized insights"
          checked={settings.personalizedInsights}
          onCheckedChange={(checked) => updateSettings({ personalizedInsights: checked })}
        />
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>What we can protect on this device</Text>
        <Text style={{ color: colors.textPrimary, fontSize: 13, lineHeight: 19, fontWeight: "600" }}>
          {platformCoverageHeadline()}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          We are honest about what each platform allows. Items marked Unsupported are blocked by the OS — we mitigate
          those with share-to-Promonize, the Assistant, and tap-to-check clipboard.
        </Text>
        {platformCapabilityMatrix().map((capability) => (
          <CapabilityRow key={capability.id} capability={capability} colors={colors} />
        ))}
        <Pressable
          onPress={() => void openLocalReview({ signal: "Test the review flow", source: "settings-test" })}
          style={[styles.link, { borderColor: colors.accentBlue }]}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Test the review intake</Text>
        </Pressable>
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Always-on, across apps</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          Promonize warns you BEFORE you act when a risky link, scam notification, or sensitive info is detected — even
          inside other apps. Turn on each capability and grant the matching permission.
        </Text>
        <PermissionRow
          title="Pre-action URL guard"
          subtitle={
            nativeShieldState?.accessibilityEnabled
              ? "Active across other apps."
              : "Requires Accessibility permission."
          }
          enabled={!!nativeShieldState?.accessibilityEnabled}
          actionLabel={nativeShieldState?.accessibilityEnabled ? "Manage" : "Enable"}
          onAction={() => nativeOpenAccessibilitySettings()}
          colors={colors}
        />
        <PermissionRow
          title="Scam-notification guard"
          subtitle={
            nativeShieldState?.notificationListenerEnabled
              ? "Watching incoming notifications."
              : "Requires Notification access permission."
          }
          enabled={!!nativeShieldState?.notificationListenerEnabled}
          actionLabel={nativeShieldState?.notificationListenerEnabled ? "Manage" : "Enable"}
          onAction={() => {
            nativeSetNotificationListenerEnabled(true);
            nativeOpenNotificationListenerSettings();
          }}
          colors={colors}
        />
        <PermissionRow
          title="System overlay (warning prompt)"
          subtitle={
            nativeShieldState?.overlayPermission
              ? "Allowed to show pre-action warnings on top."
              : "Allow Promonize to show warnings over other apps."
          }
          enabled={!!nativeShieldState?.overlayPermission}
          actionLabel={nativeShieldState?.overlayPermission ? "Manage" : "Allow"}
          onAction={() => nativeOpenOverlayPermissionSettings()}
          colors={colors}
        />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Always-on protection</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
              Keeps Promonize watching when the app is closed. Shows a small persistent notification.
            </Text>
          </View>
          <Switch
            value={!!settings.alwaysOnProtection || !!nativeShieldState?.foregroundServiceRunning}
            onValueChange={(checked) => {
              updateSettings({ alwaysOnProtection: checked });
              if (checked) {
                nativeStartForegroundProtection();
              } else {
                nativeStopForegroundProtection();
              }
            }}
          />
        </View>
        {telemetry ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {telemetry.totalEvents} pre-action events recorded · {telemetry.dangerousCount} dangerous ·{" "}
              {telemetry.cancelCount} cancelled · {telemetry.proceedCount} overridden.
            </Text>
            {telemetry.averageLatencyMs != null ? (
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Average warning latency: {telemetry.averageLatencyMs}ms · p95{" "}
                {telemetry.latencyHistogram.p95 ?? "—"}ms.
              </Text>
            ) : null}
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Detection paths:{" "}
              {Object.entries(telemetry.attribution)
                .map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`)
                .join(" · ") || "—"}.
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              High-risk verdicts upgraded beyond plain heuristics:{" "}
              {Math.round(telemetry.highRiskUpgradedRatio * 100)}% (target ≥ 70%).
            </Text>
            {telemetry.modelVersions.length ? (
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Models seen: {telemetry.modelVersions.map((m) => `${m.version} (${m.count})`).join(", ")}.
              </Text>
            ) : null}
            {telemetry.topPackages.length ? (
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Top sources: {telemetry.topPackages.map((p) => `${p.pkg} (${p.count})`).join(", ")}.
              </Text>
            ) : null}
            {nativeQueueDepth != null ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}>
                  Native deep-analysis queue: {nativeQueueDepth} pending.
                </Text>
                <Pressable
                  onPress={() => {
                    nativeFlushQueue();
                    void refreshShield();
                  }}
                  style={[styles.link, { borderColor: colors.border, paddingVertical: 4, paddingHorizontal: 8 }]}
                >
                  <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 12 }}>Flush now</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
        <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary, marginTop: 4 }]}>Sensitivity tuning</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
          Slide left for fewer interruptions (more permissive). Slide right for stricter early warnings.
        </Text>
        <View style={styles.segmentRow}>
          {[-10, -5, 0, 5, 10].map((value) => (
            <Pressable
              key={value}
              onPress={() => updateSettings({ thresholdOffset: value })}
              style={[
                styles.segmentBtn,
                {
                  borderColor: settings.thresholdOffset === value ? colors.accentBlue : colors.border,
                  backgroundColor: settings.thresholdOffset === value ? colors.accentBlue : colors.bgSecondary,
                },
              ]}
            >
              <Text style={{ color: settings.thresholdOffset === value ? "#fff" : colors.textPrimary, fontWeight: "700", fontSize: 12 }}>
                {value > 0 ? `+${value}` : value}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Live Shield Status</Text>
        <Text style={{ color: colors.textSecondary }}>
          Status: {(shieldStatus?.status || "active").toUpperCase()} • Suspicious: {shieldStatus?.suspiciousCount ?? 0} • Dangerous:{" "}
          {shieldStatus?.dangerousCount ?? 0}
        </Text>
        <Text style={{ color: colors.textSecondary }}>SMS permission: {shieldPermissions.sms ? "Granted" : "Missing"}</Text>
        <Text style={{ color: colors.textSecondary }}>Call permission: {shieldPermissions.calls ? "Granted" : "Missing"}</Text>
        <Text style={{ color: colors.textSecondary }}>Notification permission: {shieldPermissions.notifications ? "Granted" : "Missing"}</Text>
        <Pressable onPress={() => void grantShieldPermissions()} style={[styles.link, { borderColor: colors.border }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Grant / Refresh Shield Permissions</Text>
        </Pressable>
        {isNativePhoneShieldAvailable() ? (
          <>
            <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
              SMS: heuristic alerts can fire from the receiver; when JS scans and scores ≥70% risk, Promonize can also
              show a local notification (grant notification permission). Call blocking uses Android Call screening — set
              Promonize as the screening app so high-risk numbers (cached ≥70) can be rejected; behavior varies by OEM.
            </Text>
            <Pressable
              onPress={() => void nativeRequestCallScreeningRole()}
              style={[styles.link, { borderColor: colors.accentBlue }]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: "800" }}>Set as Call screening app</Text>
            </Pressable>
          </>
        ) : (
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
            Live SMS/call shielding runs in a native build (expo run:android or EAS), not in Expo Go.
          </Text>
        )}
        {shieldLoading ? <ActivityIndicator color={colors.accentBlue} /> : null}
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Subscription</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          Promonize is premium-only. Start with a {PREMIUM_TRIAL_DAYS}-day free trial after adding your payment method,
          then {formatPrice(PREMIUM_MONTHLY_PRICE)}/month unless you cancel.
        </Text>
        <View style={[styles.subscription, { borderColor: colors.border, backgroundColor: colors.bgSecondary }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 16 }}>
            Current: {subscriptionStatusLabel(subscription)}
          </Text>
          {isTrialing ? (
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
              Trial active — you'll be billed {formatPrice(PREMIUM_MONTHLY_PRICE)}/month when it ends unless you cancel in
              your store account.
            </Text>
          ) : null}
          <View style={[styles.premiumTrack, { borderColor: colors.border }]}>
            <Animated.View
              style={[
                styles.premiumFill,
                {
                  backgroundColor: colors.accentPurple,
                  width: premiumFill.interpolate({ inputRange: [0, 1], outputRange: ["20%", "100%"] }),
                },
              ]}
            />
          </View>
        </View>
        <Pressable
          onPress={openPaywall}
          style={[styles.upgradeCta, { backgroundColor: colors.accentBlue, borderColor: colors.accentBlue }]}
        >
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
            {hasAccess ? "Manage subscription" : "Start free trial"}
          </Text>
        </Pressable>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Incident Protection</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Recovery checklists & dispute wording after a hit.</Text>
          </View>
          <Switch
            value={subscription.incidentProtection}
            disabled={!canUseIncidentProtection}
            onValueChange={(v) => void toggleIncident(v)}
          />
        </View>
        {canUseIncidentProtection ? (
          <Pressable
            onPress={() => nav.navigate("IncidentProtection")}
            style={[styles.link, { borderColor: colors.border }]}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Open recovery guide</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => nav.navigate("Family")} style={[styles.link, { borderColor: colors.border }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
            {canUseFamilyMode ? "Manage family plan" : "Family plan & invite codes"}
          </Text>
        </Pressable>
        {billingAvailable ? (
          <Pressable onPress={() => void onRestorePurchases()} style={[styles.link, { borderColor: colors.border }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Restore purchases</Text>
          </Pressable>
        ) : null}
      </View>


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Account</Text>
        {user?.email ? <Text style={{ color: colors.textSecondary }}>Signed in as {user.email}</Text> : null}
      </View>

      <PaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} onPurchased={onPaywallPurchased} />


      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>Scan preferences</Text>
        <SettingToggle
          title="Link analysis"
          checked={settings.scanLinks}
          onCheckedChange={(checked) => updateSettings({ scanLinks: checked })}
        />
        <SettingToggle
          title="Detailed explanations"
          checked={settings.scamExplanations}
          disabled={!paid}
          onCheckedChange={(checked) => updateSettings({ scamExplanations: checked })}
        />
        <SettingToggle
          title="Proactive reminder nudges"
          checked={settings.proactiveAlerts}
          onCheckedChange={(checked) => updateSettings({ proactiveAlerts: checked })}
        />
        <SettingToggle
          title="Family mode"
          checked={settings.familyMode}
          disabled={!canUseFamilyMode}
          onCheckedChange={(checked) => {
            if (!canUseFamilyMode) {
              Alert.alert("Family plan", "Upgrade to the Family plan to enable shared protection settings.");
              return;
            }
            updateSettings({ familyMode: checked });
          }}
        />
      </View>

      <View style={styles.linkList}>
        <Pressable onPress={() => nav.navigate("Privacy")} style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Privacy Policy</Text>
        </Pressable>
        <Pressable onPress={() => nav.navigate("Terms")} style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Terms of Service</Text>
        </Pressable>
        <Pressable onPress={() => nav.navigate("Security")} style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Security</Text>
        </Pressable>
        <Pressable onPress={() => nav.navigate("License")} style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Open-source license</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            Alert.alert(
              "How it works",
              "Promonize is your defence. Ask before you trust and follow clear next-step guidance.",
            )
          }
          style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>How it works</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void signOut();
          }}
          style={[styles.link, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Sign Out</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function SettingToggle({
  title,
  checked,
  disabled,
  onCheckedChange,
}: {
  title: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text style={{ color: colors.textPrimary, fontWeight: "700", flex: 1, opacity: disabled ? 0.55 : 1 }}>{title}</Text>
      <Switch value={checked} disabled={disabled} onValueChange={disabled ? undefined : onCheckedChange} />
    </View>
  );
}

function CapabilityRow({
  capability,
  colors,
}: {
  capability: PlatformCapability;
  colors: { textPrimary: string; textSecondary: string; accentBlue: string; riskLow: string; riskMedium: string; riskHigh: string; border: string };
}) {
  const dotColor =
    capability.state === "available"
      ? colors.riskLow
      : capability.state === "permission-required"
        ? colors.accentBlue
        : capability.state === "partial"
          ? colors.riskMedium
          : colors.riskHigh;
  const stateLabel =
    capability.state === "available"
      ? "Active"
      : capability.state === "permission-required"
        ? "Needs permission"
        : capability.state === "partial"
          ? "Partial"
          : "Unsupported";
  return (
    <View style={{ gap: 4, marginTop: 6 }}>
      <View style={styles.row}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dotColor }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{capability.title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>{capability.description}</Text>
          {capability.caveat ? (
            <Text style={{ color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 2 }}>
              {capability.caveat}
            </Text>
          ) : null}
        </View>
        <Text style={{ color: dotColor, fontSize: 11, fontWeight: "800" }}>{stateLabel.toUpperCase()}</Text>
      </View>
    </View>
  );
}

function PermissionRow({
  title,
  subtitle,
  enabled,
  actionLabel,
  onAction,
  colors,
}: {
  title: string;
  subtitle: string;
  enabled: boolean;
  actionLabel: string;
  onAction: () => void;
  colors: { textPrimary: string; textSecondary: string; accentBlue: string; riskLow: string; border: string };
}) {
  const dot = enabled ? colors.riskLow : colors.accentBlue;
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      <View style={styles.row}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>{subtitle}</Text>
        </View>
        <Pressable onPress={onAction} style={[styles.link, { borderColor: colors.border, paddingVertical: 8, paddingHorizontal: 12 }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 12 }}>{actionLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function MonitorToggleRow({
  title,
  subtitle,
  checked,
  onCheckedChange,
  colors,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  colors: { textPrimary: string; textSecondary: string };
}) {
  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>{subtitle}</Text>
        </View>
        <Switch value={checked} onValueChange={onCheckedChange} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surfaceCardStyles.card },
  label: { fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  segmentRow: { flexDirection: "row", gap: 8 },
  segmentBtn: { flex: 1, borderWidth: layout.cardBorder, borderRadius: layout.radiusPill, paddingVertical: 10, alignItems: "center" },
  sensitivityTrack: { marginTop: 8, borderWidth: 1, borderRadius: 99, height: 10, overflow: "hidden" },
  sensitivityFill: { height: "100%", borderRadius: 99 },
  subscription: { borderRadius: 14, padding: 14, gap: 8 },
  planRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  planPill: {
    flexGrow: 1,
    minWidth: "28%",
    borderRadius: layout.radiusPill,
    paddingVertical: 11,
    alignItems: "center",
  },
  premiumTrack: { borderRadius: 99, height: 8, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.06)" },
  premiumFill: { height: "100%", borderRadius: 99 },
  upgradeCta: {
    marginTop: 4,
    borderRadius: layout.radiusPill,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  linkList: { gap: 10 },
  link: {
    borderRadius: layout.radiusPill,
    paddingVertical: 14,
    paddingHorizontal: 16,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
});
