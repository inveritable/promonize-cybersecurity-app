import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useCallback, useMemo, useRef, useState } from "react";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { Alert, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { PrimaryButton, SecondaryButton } from "../components/Buttons";
import { Screen } from "../components/Screen";
import { TacticChips } from "../components/TacticChips";
import { useTheme } from "../context/ThemeContext";
import { useAppResumed } from "../hooks/useAppResumed";
import {
  AnalysisResult,
  getRiskColor,
  loadHistoryFromSources,
  normalizeScanResult,
  postJson,
  saveScanToHistory,
} from "../lib/analysis";
import { nextStepLine, plainVerdictLabel, SCAN_DISCLAIMER, verdictAccessibilityLabel } from "../lib/riskCopy";
import {
  getClipboardSuggestSkipHash,
  hashClipboardPayload,
  setClipboardSuggestSkipHash,
  shouldSuggestForClipboard,
} from "../lib/clipboardSuggest";
import {
  clearLiveProtectionWelcomeBanner,
  getLiveDetections,
  shouldShowLiveProtectionWelcomeBanner,
  type LiveDetection,
  type LiveDetectionSeverity,
} from "../lib/liveDetections";
import {
  confirmIntervention,
  detectSensitiveSendSignals,
  ensureUrlScheme,
  hasLikelyCryptoAddress,
} from "../lib/interventions";
import { fetchShieldStatus, getQueuedShieldEvents, getShieldPermissions, openUrlWithShield, ShieldStatus, type ShieldPermissionState } from "../lib/phoneShield";
import { computeSafetyScore, heroAccentForScore, heroGradientForScore, isStrongSafetyScore } from "../lib/safetyScore";
import { loadInterceptions } from "../lib/interceptionEvents";
import { buildReasonLineFromSignals, humanizeRelativeTime, narrateInterception } from "../lib/defenceVoice";
import { getHomeCoverageRows, homeCoverageStatusLabel } from "../lib/homeCoverage";
import { loadSettings, type ProtectionSettings } from "../lib/settings";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";
import { fonts } from "../theme/typography";

/** Tab routes + root stack modals (live protection, control panel) for correct `navigate` typing and bubbling. */
type HomeScreenNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "Home">,
  NativeStackNavigationProp<RootStackParamList>
>;

type ActivityRow = { id: string; title: string; reason: string; actionTaken: string; createdAt: string };

function riskLevelIconName(level: AnalysisResult["riskLevel"]): keyof typeof Ionicons.glyphMap {
  if (level === "high") return "warning";
  if (level === "medium") return "alert-circle";
  return "checkmark-circle";
}

function inferLiveDetectionSeverity(row: LiveDetection): LiveDetectionSeverity {
  if (row.severity === "high" || row.severity === "medium" || row.severity === "low") return row.severity;
  if (row.kind === "demo") return "medium";
  if (row.kind === "link" && /blocked/i.test(row.title)) return "high";
  if (row.kind === "link") return "medium";
  return "medium";
}

function liveDetectionSeverityMeta(severity: LiveDetectionSeverity): {
  emoji: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (severity === "high") return { emoji: "🔴", label: "Scam", icon: "flame" };
  if (severity === "medium") return { emoji: "⚠️", label: "Suspicious", icon: "alert-circle" };
  return { emoji: "🟢", label: "Safe", icon: "checkmark-circle" };
}

function detectManipulationSignals(inputText: string, reasons: string[]) {
  const text = `${inputText} ${reasons.join(" ")}`.toLowerCase();
  const signals: string[] = [];
  if (/(act now|urgent|immediately|limited time|expires|last chance|verify now)/.test(text)) {
    signals.push("Urgency pressure");
  }
  if (/(bank|delivery|courier|boss|manager|support|government|irs|paypal|microsoft|apple)/.test(text)) {
    signals.push("Possible impersonation");
  }
  if (/(afraid|fear|final warning|suspend|account locked|penalty|refund|help me|emergency|family)/.test(text)) {
    signals.push("Emotional manipulation");
  }
  return signals.slice(0, 3);
}

export default function HomeScreen() {
  const nav = useNavigation<HomeScreenNav>();
  const { colors } = useTheme();
  const [protectionSettings, setProtectionSettings] = useState<ProtectionSettings | null>(null);
  const [liveDetections, setLiveDetections] = useState<LiveDetection[]>([]);
  const [welcomeBanner, setWelcomeBanner] = useState(false);
  const [shieldQueuePreview, setShieldQueuePreview] = useState<LiveDetection[]>([]);
  const [activityRows, setActivityRows] = useState<ActivityRow[]>([]);
  const [recent, setRecent] = useState<AnalysisResult[]>([]);
  const [shieldStatus, setShieldStatus] = useState<ShieldStatus | null>(null);
  const [shieldPermissions, setShieldPermissions] = useState<ShieldPermissionState | null>(null);
  const [input, setInput] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [lastResult, setLastResult] = useState<AnalysisResult | null>(null);
  const [resultExpanded, setResultExpanded] = useState(false);
  const [lastScanInput, setLastScanInput] = useState("");
  const [clipboardLink, setClipboardLink] = useState<string | null>(null);
  const [dangerVisible, setDangerVisible] = useState(false);
  const [error, setError] = useState("");

  const statusTitle = shieldStatus?.status === "degraded" ? "Something needs your attention" : "You're safe right now";
  const systemProtected = shieldStatus?.status !== "degraded" && shieldStatus?.status !== "warning";
  const liveProtectionOn = protectionSettings?.liveProtectionEnabled ?? false;
  const defenceFullyActive = systemProtected && liveProtectionOn;
  const defenceStandby = systemProtected && !liveProtectionOn;

  const suspiciousToday = useMemo(() => recent.filter((item) => item.riskLevel !== "low").length, [recent]);

  const safetyScore = useMemo(
    () =>
      computeSafetyScore({
        liveProtectionEnabled: liveProtectionOn,
        permissions: shieldPermissions,
        suspiciousScanCount: suspiciousToday,
        shieldStatus,
        settings: protectionSettings,
      }),
    [liveProtectionOn, shieldPermissions, suspiciousToday, shieldStatus, protectionSettings],
  );

  const heroGradient = useMemo(
    () => heroGradientForScore(safetyScore, colors),
    [safetyScore, colors],
  );

  const scoreHealthy = isStrongSafetyScore(safetyScore);

  const statusHeadline = scoreHealthy && liveProtectionOn
    ? "Defence Active"
    : !systemProtected
      ? shieldStatus?.status === "warning"
        ? "Review alerts"
        : "Needs attention"
      : defenceFullyActive
        ? "Defence Active"
        : "Limited protection";

  const statusSubline = scoreHealthy && liveProtectionOn
    ? "Watching apps, messages, and links in real time"
    : !systemProtected
      ? shieldStatus?.status === "warning"
        ? "Elevated activity — review recent alerts"
        : "Immediate attention required — open Assistant"
      : defenceFullyActive
        ? "Watching apps, messages, and links in real time"
        : "Real-time protection is off. Scan messages and links, or turn on live protection for automatic monitoring.";

  const heroStateEmoji = scoreHealthy && liveProtectionOn
    ? "🟢"
    : !systemProtected
      ? shieldStatus?.status === "warning"
        ? "⚠️"
        : "🔴"
      : defenceFullyActive
        ? "🟢"
        : "🟡";

  const protectionScoreAccentColor = heroAccentForScore(safetyScore, colors);

  const liveProtectionMetricColor = liveProtectionOn
    ? colors.riskLow
    : !scoreHealthy && !systemProtected
      ? colors.riskHigh
      : colors.riskMedium;

  const heroAccentColor = heroAccentForScore(safetyScore, colors);

  const deliveryRelated = useMemo(
    () =>
      recent.filter((item) => {
        const text = `${item.inputText} ${item.reasons.join(" ")}`.toLowerCase();
        return text.includes("delivery") || text.includes("package") || text.includes("courier");
      }).length,
    [recent],
  );
  const recentPreview = useMemo(() => recent.slice(0, 3), [recent]);

  const scoreLabel = safetyScore >= 90 ? "EXCELLENT" : safetyScore >= 75 ? "STRONG" : safetyScore >= 55 ? "FAIR" : "LOW";
  const backgroundProtectionOn = Boolean(protectionSettings?.alwaysOnProtection);
  const threatIntelLabel = systemProtected ? "Up to date" : "Needs review";

  const openLiveProtectionSetup = useCallback(() => {
    nav.navigate("LiveProtectionOnboarding");
  }, [nav]);

  const openDefenceControlPanel = useCallback(() => {
    nav.navigate("DefenceControlPanel");
  }, [nav]);

  const refreshHistory = useCallback(async () => {
    const history = await loadHistoryFromSources();
    setRecent(history.slice(0, 4));
  }, []);

  const refreshLiveSurface = useCallback(async () => {
    const [settingsRow, detections, showWelcome, intercepts, perms] = await Promise.all([
      loadSettings(),
      getLiveDetections(12),
      shouldShowLiveProtectionWelcomeBanner(),
      loadInterceptions(20),
      getShieldPermissions(),
    ]);
    setProtectionSettings(settingsRow);
    setShieldPermissions(perms);
    setLiveDetections(detections);
    setWelcomeBanner(showWelcome && settingsRow.liveProtectionEnabled);
    const q: LiveDetection[] = getQueuedShieldEvents(10).map((e) => {
      const sev: LiveDetectionSeverity = e.type === "url" ? "high" : "medium";
      return {
        id: `queue-${e.createdAt}-${e.type}`,
        kind: e.type === "url" ? ("link" as const) : ("message" as const),
        title: e.type === "url" ? "Blocked a phishing attempt" : "Flagged risky message",
        detail: "Action: queued for sync",
        reasonLine: buildReasonLineFromSignals(e.summary || ""),
        severity: sev,
        createdAt: e.createdAt,
      };
    });
    setShieldQueuePreview(q);
    const rows = intercepts.map((evt, idx) => {
      const voice = narrateInterception(evt);
      return {
        id: `${evt.payloadKey || evt.kind}-${evt.createdAt}-${idx}`,
        title: voice.title,
        reason: voice.reason,
        actionTaken: voice.actionTaken,
        createdAt: new Date(evt.createdAt).toISOString(),
      };
    });
    setActivityRows(rows.slice(0, 12));
  }, []);

  const runDefenceCheck = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const scanType = /https?:\/\/|www\./i.test(text) ? "link" : "text";
    if (scanType === "text") {
      const sensitiveSignals = detectSensitiveSendSignals(text);
      if (sensitiveSignals.length > 0) {
        const shouldProceed = await confirmIntervention({
          title: "Sensitive information detected",
          message: `This may expose private data.\n\n${sensitiveSignals[0].title}: ${sensitiveSignals[0].detail}`,
          proceedText: "Scan anyway",
        });
        if (!shouldProceed) return;
      }
    }
    setLastScanInput(text);
    setIsAnalyzing(true);
    setError("");
    try {
      const endpoint = scanType === "link" ? "/scan/link" : "/scan/text";
      const payload = await postJson<Record<string, unknown>>(endpoint, { text });
      const result = normalizeScanResult(text, payload, scanType);
      setResultExpanded(false);
      setLastResult(result);
      setInput("");
      try {
        if (result.riskLevel === "high") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } else if (result.riskLevel === "medium") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        } else {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      } catch {
        /* haptics optional */
      }
      void saveScanToHistory(result, "home");
      void refreshHistory();
      if (result.riskLevel === "high") setDangerVisible(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not analyze right now.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const runDefenceCheckRef = useRef(runDefenceCheck);
  runDefenceCheckRef.current = runDefenceCheck;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void refreshHistory();
      void refreshLiveSurface();
      fetchShieldStatus()
        .then((s) => {
          if (!cancelled) setShieldStatus(s);
        })
        .catch(() => null);

      const clipboardTask = async () => {
        try {
          const clipPeek = (await Clipboard.getStringAsync()).trim();
          if (!cancelled && /^https?:\/\//i.test(clipPeek)) {
            setClipboardLink(clipPeek);
          } else if (!cancelled) {
            setClipboardLink(null);
          }
        } catch {
          if (!cancelled) setClipboardLink(null);
        }
        try {
          const s = await loadSettings();
          const allowClipboard =
            s.personalizedInsights || (s.liveProtectionEnabled && s.monitorClipboard);
          if (cancelled || !allowClipboard) return;
          await new Promise((r) => setTimeout(r, 500));
          if (cancelled) return;
          const clip = (await Clipboard.getStringAsync()).trim();
          if (!clip || !shouldSuggestForClipboard(clip)) return;
          if (hasLikelyCryptoAddress(clip)) {
            Alert.alert(
              "Potential crypto transfer detected",
              "This clipboard text looks like a wallet address. Scammers often replace copied addresses. Confirm destination before sending funds.",
              [
                { text: "Dismiss", style: "cancel" },
                { text: "Scan this now", onPress: () => void runDefenceCheckRef.current(clip) },
              ],
            );
            return;
          }
          const h = hashClipboardPayload(clip);
          const skip = await getClipboardSuggestSkipHash();
          if (skip === h || cancelled) return;
          if (s.clipboardAutoScanAuthorized) {
            // One-time consent path from permission setup: scan automatically without per-item dialog.
            void setClipboardSuggestSkipHash(h);
            void runDefenceCheckRef.current(clip);
            return;
          }
          Alert.alert(
            "Analyze clipboard?",
            "Promonize can scan the text you copied — only if you confirm. Turn this off anytime under Settings → Personalized insights.",
            [
              { text: "Not now", style: "cancel", onPress: () => void setClipboardSuggestSkipHash(h) },
              { text: "Analyze", onPress: () => void runDefenceCheckRef.current(clip) },
            ],
          );
        } catch {
          /* Clipboard unavailable on some configurations */
        }
      };
      void clipboardTask();

      return () => {
        cancelled = true;
        setClipboardLink(null);
      };
    }, [refreshHistory, refreshLiveSurface]),
  );

  useAppResumed(refreshLiveSurface);

  const pasteFromClipboard = async () => {
    const clip = (await Clipboard.getStringAsync()).trim();
    if (!clip) return;
    setInput(clip);
  };

  const askChip = (value: string) => {
    if (value === "Is this a scam?") {
      setInput(value);
      void runDefenceCheck(value);
      return;
    }
    if (value === "Check a link") {
      nav.navigate("Assistant", { prefillQuestion: "Can you check this link for me?" });
      return;
    }
    nav.navigate("Assistant", { prefillQuestion: value });
  };

  const commonThreatLabel = deliveryRelated > 0 ? "delivery scams" : "social engineering";
  const threatsBlocked = useMemo(() => recent.filter((item) => item.riskLevel === "high").length, [recent]);

  const mergedLiveDetections = useMemo(() => {
    const map = new Map<string, LiveDetection>();
    [...shieldQueuePreview, ...liveDetections].forEach((row) => map.set(row.id, row));
    return [...map.values()]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 10);
  }, [shieldQueuePreview, liveDetections]);

  const protectionCoverageRows = useMemo(() => getHomeCoverageRows(), []);

  const dismissWelcome = useCallback(async () => {
    await clearLiveProtectionWelcomeBanner();
    setWelcomeBanner(false);
  }, []);

  const manipulationSignals = useMemo(
    () => (lastResult ? detectManipulationSignals(lastResult.inputText, lastResult.reasons) : []),
    [lastResult],
  );

  return (
    <Screen includeTopInset={false} contentStyle={styles.screenContent}>
      {welcomeBanner ? (
        <View style={[styles.welcomeBanner, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Ionicons name="sparkles-outline" size={22} color={colors.accentBlue} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.welcomeTitle, { color: colors.textPrimary }]}>You're protected in the background</Text>
            <Text style={[styles.welcomeBody, { color: colors.textSecondary }]}>
              {protectionSettings?.monitorClipboard
                ? "We watch messages, links, and copied URLs in the background. Risky activity will show up under Live detections."
                : "We watch messages and links in the background. When something looks risky, you'll see it under Live detections."}
            </Text>
          </View>
          <Pressable onPress={() => void dismissWelcome()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Dismiss">
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <LinearGradient colors={heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroGradient}>
          <View
            style={[
              styles.heroBadge,
              { backgroundColor: liveProtectionOn ? `${colors.riskLow}18` : `${colors.riskMedium}1A` },
            ]}
          >
            <View style={[styles.heroBadgeDot, { backgroundColor: liveProtectionOn ? colors.riskLow : colors.riskMedium }]} />
            <Text style={{ color: liveProtectionOn ? colors.riskLow : colors.riskMedium, fontWeight: "700", fontSize: 13 }}>
              {liveProtectionOn ? "Live protection on" : "Live protection off"}
            </Text>
          </View>

          <View style={[styles.heroIconWrap, { backgroundColor: `${heroAccentColor}16` }]}>
            <Ionicons
              name={scoreHealthy && liveProtectionOn ? "shield-checkmark" : defenceStandby ? "shield-half-outline" : "shield-outline"}
              size={48}
              color={heroAccentColor}
            />
          </View>

          <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>{statusHeadline.replace(/\u2022/g, "")}</Text>
          <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]} numberOfLines={3}>
            {statusSubline}
          </Text>

          {!liveProtectionOn ? (
            <PrimaryButton label="Turn on live protection" onPress={openLiveProtectionSetup} style={{ alignSelf: "stretch" }} />
          ) : (
            <Pressable
              onPress={openDefenceControlPanel}
              style={[styles.heroLinkRow, { backgroundColor: `${colors.riskLow}14` }]}
              accessibilityRole="button"
              accessibilityLabel="Open Defence Control Panel"
            >
              <Text style={{ color: colors.riskLow, fontWeight: "700" }}>Open control panel</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.riskLow} />
            </Pressable>
          )}
        </LinearGradient>

        <View style={styles.statsRow}>
          <View style={styles.statTile}>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>{recent.length}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Scans</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <View style={styles.statTile}>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>{threatsBlocked}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Blocked</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <View style={styles.statTile}>
            <Text style={[styles.statValue, { color: protectionScoreAccentColor }]}>{safetyScore}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Score</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <View style={styles.statTile}>
            <Text style={[styles.statValue, { color: liveProtectionMetricColor }]}>{liveProtectionOn ? "On" : "Off"}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Live</Text>
          </View>
        </View>
      </View>

      <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={[styles.scanCardTitle, { color: colors.textPrimary }]}>Check something</Text>
        <Text style={[styles.scanCardHint, { color: colors.textSecondary }]}>Paste a message, link, or number</Text>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="What do you want checked?"
          placeholderTextColor={colors.textMuted}
          style={[styles.scanInput, { color: colors.textPrimary, backgroundColor: colors.bgSecondary }]}
          multiline
        />
        <Pressable
          onPress={() => void pasteFromClipboard()}
          hitSlop={8}
          style={styles.pasteLink}
          accessibilityRole="button"
          accessibilityLabel="Paste from clipboard"
        >
          <Ionicons name="clipboard-outline" size={18} color={colors.accentBlue} />
          <Text style={[styles.pasteLinkText, { color: colors.accentBlue }]}>Paste from clipboard</Text>
        </Pressable>
        <PrimaryButton
          label={isAnalyzing ? "Checking…" : "Scan now"}
          onPress={() => void runDefenceCheck(input)}
          disabled={!input.trim()}
          loading={isAnalyzing}
        />
      </View>

      {liveProtectionOn ? (
        <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Coverage</Text>
          <Text style={[styles.coverageSubhead, { color: colors.textSecondary }]}>
            What we monitor on this device
          </Text>
          {protectionCoverageRows.map((row) => {
            const { emoji, text } = homeCoverageStatusLabel(row.status);
            return (
              <View key={row.id} style={[styles.row, { justifyContent: "space-between" }]}>
                <Text style={{ color: colors.textPrimary, flex: 1 }}>{row.label}</Text>
                <Text style={{ color: colors.textSecondary, fontWeight: "700", fontSize: 13 }}>
                  {emoji} {text}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {liveProtectionOn ? (
        <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Live detections</Text>
          {mergedLiveDetections.length === 0 ? (
            <Text style={{ color: colors.textSecondary }}>
              No activity yet. When a link is blocked or a message looks risky, it will appear here.
            </Text>
          ) : (
            mergedLiveDetections.map((row) => {
              const isDemo = row.kind === "demo";
              const severity = inferLiveDetectionSeverity(row);
              const meta = liveDetectionSeverityMeta(severity);
              const iconColor =
                severity === "high" ? colors.riskHigh : severity === "medium" ? colors.riskMedium : colors.riskLow;
              const iconName = isDemo ? "shield-half-outline" : meta.icon;
              return (
                <View
                  key={row.id}
                  style={[styles.listRow, { backgroundColor: colors.bgSecondary }]}
                >
                  <View style={styles.liveDetectionIconCol}>
                    <Ionicons
                      name={iconName}
                      size={22}
                      color={isDemo ? colors.accentBlue : iconColor}
                    />
                    {isDemo ? null : (
                      <Text style={[styles.liveDetectionSeverityTag, { color: colors.textSecondary }]}>
                        {meta.emoji} {meta.label}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    {isDemo ? (
                      <View style={[styles.demoEventBadge, { backgroundColor: `${colors.accentBlue}18` }]}>
                        <Text style={[styles.demoEventBadgeText, { color: colors.accentBlue }]}>DEMO EVENT</Text>
                      </View>
                    ) : null}
                    <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>{row.title}</Text>
                    {row.reasonLine ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4, fontWeight: "600" }}>
                        {row.reasonLine}
                      </Text>
                    ) : null}
                    {row.detail ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }} numberOfLines={3}>
                        {row.detail}
                      </Text>
                    ) : null}
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 6 }}>
                      {new Date(row.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : null}

      <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Activity</Text>
          <Pressable onPress={() => nav.navigate("History")}>
            <Text style={{ color: colors.accentBlue, fontWeight: "600" }}>Open timeline</Text>
          </Pressable>
        </View>
        {activityRows.length === 0 ? (
          <Text style={{ color: colors.textSecondary, lineHeight: 22 }}>
            Scans, warnings, and blocked threats will show up here.
          </Text>
        ) : (
          activityRows.slice(0, 5).map((row) => (
            <View key={row.id} style={[styles.listRow, { backgroundColor: colors.bgSecondary }]}>
              <Ionicons name="pulse" size={19} color={colors.accentBlue} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{row.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{row.reason}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
                  {humanizeRelativeTime(row.createdAt)} · Action: {row.actionTaken}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>

      {Platform.OS === "ios" ? (
        <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>iOS Guided Protection</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 20 }}>
            iOS does not allow silent cross-app interception. Use guided protection: Share to Promonize, paste for quick checks,
            and ask Assistant before acting.
          </Text>
          <Pressable
            onPress={() => nav.navigate("Assistant", { prefillQuestion: "Can you check this copied link before I open it?" })}
            style={[styles.assistantCta, { borderColor: colors.accentBlue, backgroundColor: colors.bgSecondary }]}
          >
            <Text style={{ color: colors.accentBlue, fontWeight: "700" }}>Open Guided Check</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.quickActionsRow}>
        {[
          { title: "Is this a scam?", sub: "Analyze a message", icon: "help-circle-outline" as const },
          { title: "Check a link", sub: "Scan URL", icon: "link-outline" as const },
          { title: "Should I trust this?", sub: "Get AI opinion", icon: "shield-outline" as const },
        ].map((item) => (
          <Pressable
            key={item.title}
            onPress={() => askChip(item.title)}
            style={[styles.quickActionCard, { backgroundColor: colors.bgSecondary }]}
          >
            <View style={styles.quickActionTop}>
              <Ionicons name={item.icon} size={17} color={colors.accentBlue} />
              <Text style={[styles.quickActionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                {item.title}
              </Text>
            </View>
            <Text style={[styles.quickActionSub, { color: colors.textSecondary }]}>{item.sub}</Text>
          </Pressable>
        ))}
      </View>

      {clipboardLink && !input.trim() ? (
        <Pressable
          onPress={() => void runDefenceCheck(clipboardLink)}
          style={[styles.clipboardLinkChip, { backgroundColor: colors.bgSecondary }]}
        >
          <Ionicons name="link" size={18} color={colors.accentBlue} />
          <Text style={{ color: colors.accentBlue, fontWeight: "600", flex: 1 }} numberOfLines={1}>
            Scan copied link
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.accentBlue} />
        </Pressable>
      ) : null}

      {error ? (
        <View style={[styles.errorBanner, { borderColor: colors.riskHigh, backgroundColor: colors.cardBg }]}>
          <Text style={{ color: colors.riskHigh, fontWeight: "600", flex: 1 }}>{error}</Text>
          {lastScanInput ? (
            <Pressable
              onPress={() => void runDefenceCheck(lastScanInput)}
              style={[styles.retryBtn, { borderColor: colors.accentBlue }]}
            >
              <Text style={{ color: colors.accentBlue, fontWeight: "700" }}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {lastResult ? (
        <View style={[styles.resultCard, { borderColor: getRiskColor(lastResult.riskLevel), backgroundColor: colors.cardBg }]}>
          <View
            style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            accessibilityLabel={verdictAccessibilityLabel(lastResult.riskLevel)}
          >
            <Ionicons
              name={riskLevelIconName(lastResult.riskLevel)}
              size={24}
              color={getRiskColor(lastResult.riskLevel)}
            />
            <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 17, flex: 1 }}>
              {plainVerdictLabel(lastResult.riskLevel)}
            </Text>
          </View>
          <Text style={{ color: colors.textPrimary, fontWeight: "600", fontSize: 15, marginTop: 6 }}>
            {nextStepLine(lastResult)}
          </Text>
          <Text style={{ color: colors.textSecondary, marginTop: 8, lineHeight: 20 }}>
            {lastResult.reasons[0] || lastResult.explanation}
          </Text>
          {manipulationSignals.length ? (
            <View style={[styles.intentCard, { backgroundColor: colors.bgSecondary, borderColor: colors.border }]}>
              <Text style={[styles.intentTitle, { color: colors.textPrimary }]}>Context-aware read</Text>
              {manipulationSignals.map((signal) => (
                <Text key={signal} style={{ color: colors.textSecondary, lineHeight: 19 }}>
                  • {signal}
                </Text>
              ))}
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
                We analyze manipulation patterns, not only technical signatures.
              </Text>
            </View>
          ) : null}
          {resultExpanded ? (
            <View style={{ marginTop: 8, gap: 6 }}>
              {lastResult.reasons.slice(1).map((r, i) => (
                <Text key={`${r}-${i}`} style={{ color: colors.textSecondary, lineHeight: 20 }}>
                  • {r}
                </Text>
              ))}
              <TacticChips tactics={lastResult.tactics} />
            </View>
          ) : null}
          <Pressable onPress={() => setResultExpanded((v) => !v)} style={{ alignSelf: "flex-start", paddingVertical: 10 }}>
            <Text style={{ color: colors.accentBlue, fontWeight: "700" }}>{resultExpanded ? "Hide details" : "Full details"}</Text>
          </Pressable>
          <Pressable
            onPress={() => nav.navigate("Assistant", { prefillQuestion: `Help me understand this scan: ${lastResult.inputText}` })}
            style={[styles.assistantCta, { borderColor: colors.accentBlue, backgroundColor: colors.bgSecondary }]}
          >
            <Text style={{ color: colors.accentBlue, fontWeight: "700" }}>Open in Assistant</Text>
          </Pressable>
          {lastResult.scanType === "link" ? (
            <Pressable
              onPress={async () => {
                try {
                  const guarded = await openUrlWithShield(ensureUrlScheme(lastResult.inputText));
                  if (guarded.blocked) {
                    const reason = guarded.detail?.reasons?.[0] || "This looks like a scam or phishing page.";
                    Alert.alert("This link may try to steal your info", reason, [
                      { text: "Go back", style: "cancel" },
                      {
                        text: "Continue anyway",
                        style: "destructive",
                        onPress: () => {
                          void Linking.openURL(ensureUrlScheme(lastResult.inputText));
                        },
                      },
                    ]);
                  }
                } catch (e) {
                  const msg = e instanceof Error ? e.message : "Could not pre-check this link right now.";
                  Alert.alert("Unable to open safely", msg);
                }
              }}
              style={[styles.assistantCta, { borderColor: colors.riskHigh, backgroundColor: colors.bgSecondary, marginTop: 10 }]}
            >
              <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>Open link with protection</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              setLastResult(null);
              setResultExpanded(false);
            }}
            style={{ alignSelf: "flex-start", paddingVertical: 8 }}
          >
            <Text style={{ color: colors.textMuted, fontWeight: "500", fontSize: 13 }}>Dismiss</Text>
          </Pressable>
          <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 4 }}>{SCAN_DISCLAIMER}</Text>
        </View>
      ) : null}

      <View style={[styles.surfaceCard, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Recent scans</Text>
          <Pressable onPress={() => nav.navigate("History")}>
            <Text style={{ color: colors.accentBlue, fontWeight: "600" }}>See all</Text>
          </Pressable>
        </View>
        {recentPreview.length === 0 ? (
          <Text style={{ color: colors.textSecondary }}>No scans yet. Use Scan something above to check a message or link.</Text>
        ) : (
          recentPreview.map((item, index) => (
            <Pressable
              key={`${item.id}-${item.timestamp.getTime()}-${index}`}
              onPress={() => nav.navigate("Assistant", { prefillQuestion: `Review this: ${item.inputText}` })}
              style={[styles.listRow, { backgroundColor: colors.bgSecondary }]}
            >
              <Ionicons name={riskLevelIconName(item.riskLevel)} size={22} color={getRiskColor(item.riskLevel)} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: "600" }} numberOfLines={1}>
                  {item.inputText}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {item.riskLevel === "high" ? "Dangerous" : item.riskLevel === "medium" ? "Suspicious" : "Safe"} ·{" "}
                  {item.scanType === "link" ? "Link" : "Message"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
            </Pressable>
          ))
        )}
      </View>

      <Pressable
        onPress={() => nav.navigate("History")}
        style={[styles.historyFooterBtn, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}
      >
        <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>Review scan history</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      </Pressable>

      <Modal visible={dangerVisible} animationType="fade" transparent onRequestClose={() => setDangerVisible(false)}>
        <View style={styles.scrim}>
          <View style={[styles.interruptCard, { backgroundColor: colors.bg, borderColor: colors.riskHigh }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="warning" size={28} color={colors.riskHigh} />
              <Text style={{ color: colors.riskHigh, fontWeight: "800", fontSize: 22, flex: 1 }}>Stop</Text>
            </View>
            <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 18 }}>
              This looks like a scam trying to rush you into acting.
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              Promonize found high-risk signals. If you've interacted already, open Assistant for recovery steps.
            </Text>
            <View style={{ gap: 6, paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted, fontWeight: "600", fontSize: 12 }}>Quick safety check</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>• I have not sent money, gift cards, or crypto.</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>• I have not installed remote-access or "security" apps they asked for.</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>• I will verify using a phone number or site I found myself — not from this message.</Text>
            </View>
            <View style={styles.actionsRow}>
              <Pressable onPress={() => setDangerVisible(false)} style={[styles.secondaryAction, { borderColor: colors.border }]}>
                <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>Go back</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setDangerVisible(false);
                }}
                style={[styles.secondaryAction, { borderColor: colors.riskHigh }]}
              >
                <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>Continue anyway</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function suspiciousPlural(count: number) {
  return count === 1 ? "" : "s";
}

const styles = StyleSheet.create({
  screenContent: { paddingTop: 10, paddingBottom: 28, gap: 20 },
  surfaceCard: {
    borderRadius: layout.radiusCard,
    padding: 20,
    gap: 14,
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    overflow: "hidden",
  },
  heroGradient: {
    marginHorizontal: -18,
    marginTop: -18,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    alignItems: "center",
    gap: 12,
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: layout.radiusPill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  heroBadgeDot: { width: 8, height: 8, borderRadius: 99 },
  heroIconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    fontSize: 26,
    fontFamily: fonts.semibold,
    letterSpacing: -0.35,
    textAlign: "center",
  },
  heroSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.regular,
    textAlign: "center",
    maxWidth: 320,
  },
  heroLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    alignSelf: "stretch",
    borderRadius: layout.radiusPill,
    paddingVertical: 14,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  statTile: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 4 },
  statValue: { fontSize: 22, fontFamily: fonts.semibold, letterSpacing: -0.3 },
  statLabel: { fontSize: 12, fontFamily: fonts.medium },
  statDivider: { width: 1, height: 36, opacity: 0.8 },
  welcomeBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderRadius: layout.radiusCard,
    padding: 16,
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  welcomeTitle: { fontSize: 15, fontFamily: fonts.semibold },
  welcomeBody: { fontSize: 13, lineHeight: 19, marginTop: 4, fontFamily: fonts.regular },
  listRow: {
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  liveDetectionIconCol: { alignItems: "center", gap: 4, width: 56 },
  liveDetectionSeverityTag: { fontSize: 10, fontWeight: "700", textAlign: "center" },
  demoEventBadge: {
    alignSelf: "flex-start",
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    marginBottom: 6,
  },
  demoEventBadgeText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  coverageSubhead: { fontSize: 13, lineHeight: 18, marginTop: -4, marginBottom: 4 },
  scanCardTitle: { fontSize: 20, fontFamily: fonts.semibold, letterSpacing: -0.2 },
  scanCardHint: { fontSize: 14, lineHeight: 20, marginTop: -6, fontFamily: fonts.regular },
  scanInput: {
    minHeight: 96,
    fontSize: 16,
    fontFamily: fonts.regular,
    textAlignVertical: "top",
    paddingVertical: 14,
    paddingHorizontal: 14,
    fontWeight: "400",
    borderRadius: 14,
  },
  pasteLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingHorizontal: 2 },
  pasteLinkText: { fontSize: 15, fontWeight: "600" },
  quickActionsRow: { flexDirection: "row", gap: 12 },
  quickActionCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 4,
  },
  quickActionTop: { flexDirection: "row", alignItems: "center", gap: 4 },
  quickActionTitle: { fontSize: 13, fontWeight: "700", flex: 1 },
  quickActionSub: { fontSize: 12 },
  clipboardLinkChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusInner,
    padding: 12,
  },
  retryBtn: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    paddingVertical: 9,
    paddingHorizontal: 16,
  },
  assistantCta: {
    alignSelf: "stretch",
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    minHeight: 52,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  chip: {
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    paddingVertical: 8,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  chipText: { fontWeight: "500", fontSize: 13 },
  resultCard: {
    borderRadius: layout.radiusCard,
    padding: 18,
    gap: 8,
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  intentCard: {
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
    gap: 2,
  },
  intentTitle: { fontWeight: "700", marginBottom: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 18, fontFamily: fonts.semibold, letterSpacing: -0.15 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  historyFooterBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: layout.radiusPill,
    minHeight: 54,
    paddingVertical: 16,
    paddingHorizontal: 20,
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  actionsRow: { flexDirection: "row", gap: 10 },
  secondaryAction: {
    flex: 1,
    borderWidth: layout.cardBorder,
    borderRadius: layout.radiusPill,
    minHeight: 50,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: 20 },
  interruptCard: {
    borderRadius: layout.radiusCard,
    padding: 16,
    gap: 12,
    width: "100%",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});