import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { CompositeNavigationProp, RouteProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, Image, LayoutAnimation, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { logoSource } from "../brandingAssets";
import { Screen } from "../components/Screen";
import { surfaceCardStyles, surfaceStyles } from "../components/SurfaceCard";
import { TacticChips } from "../components/TacticChips";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import { confirmIntervention, detectSensitiveSendSignals } from "../lib/interventions";
import { AnalysisResult, getRiskColor, normalizeScanResult, postJson, saveScanToHistory } from "../lib/analysis";
import { nativeBlockCallerNumber } from "../lib/phoneShieldNative";
import { defaultSettings, loadSettings, ProtectionSettings } from "../lib/settings";
import { suggestPlaybookFromScan } from "../lib/incidentRecovery";
import { effectiveDetailedExplanations } from "../lib/subscription";
import type { MainTabParamList, RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type ChatMessage = { id: string; role: "assistant" | "user"; text: string; scan?: AnalysisResult };

const starterPrompts = ["Is this a scam?", "Should I trust this?", "What makes this dangerous?"];
type AssistantRoute = RouteProp<MainTabParamList, "Assistant">;
type AssistantNav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, "Assistant">,
  NativeStackNavigationProp<RootStackParamList>
>;
const ASSISTANT_LOGO_SIZE = 20;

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

function looksLikeScanIntent(text: string) {
  return /https?:\/\/|www\.|scam|phish|suspicious|unsafe|fraud|trust this|check this|is this safe|should i trust|message says|link/i.test(
    text.toLowerCase(),
  );
}

function looksLikeNewScanContent(text: string) {
  return /https?:\/\/|www\.\S+/i.test(text) || text.trim().length > 320;
}

async function fetchAssistantAnswer(question: string, scan: AnalysisResult): Promise<string> {
  const payload = await postJson<{ answer?: string }>("/scan/assistant", { question, scan });
  return typeof payload?.answer === "string" && payload.answer.trim()
    ? payload.answer.trim()
    : "I couldn't generate a follow-up answer right now.";
}

async function fetchGeneralChatAnswer(question: string, lastScan: AnalysisResult | null): Promise<string> {
  const payload = await postJson<{ answer?: string }>("/scan/chat", {
    question,
    lastScan: lastScan ?? undefined,
  });
  return typeof payload?.answer === "string" && payload.answer.trim()
    ? payload.answer.trim()
    : "I couldn't reach the assistant right now. Check your connection and try again.";
}

export default function AssistantScreen() {
  const { colors } = useTheme();
  const { subscription, canUseIncidentProtection } = useSubscription();
  const nav = useNavigation<AssistantNav>();
  const route = useRoute<AssistantRoute>();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "assistant-intro",
      role: "assistant",
      text: "I’m your Promonize guardian. Paste a message, link, or concern and I’ll tell you exactly what to do next.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [dangerScan, setDangerScan] = useState<AnalysisResult | null>(null);
  const [mode, setMode] = useState<"assistant" | "suspicious">("assistant");
  const [settings, setSettings] = useState<ProtectionSettings>(defaultSettings);
  const [lastScanContext, setLastScanContext] = useState<AnalysisResult | null>(null);
  const avatarSpin = useRef(new Animated.Value(0)).current;
  const dotA = useRef(new Animated.Value(0)).current;
  const dotB = useRef(new Animated.Value(0)).current;
  const dotC = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(avatarSpin, { toValue: 1, duration: 2800, easing: Easing.linear, useNativeDriver: true }),
    );
    spinLoop.start();
    return () => spinLoop.stop();
  }, [avatarSpin]);

  useEffect(() => {
    if (!isSending) return;
    const bounce = (v: Animated.Value, delay = 0) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, { toValue: -5, duration: 240, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 240, useNativeDriver: true }),
        ]),
      );
    const a = bounce(dotA, 0);
    const b = bounce(dotB, 120);
    const c = bounce(dotC, 240);
    a.start();
    b.start();
    c.start();
    return () => {
      a.stop();
      b.stop();
      c.stop();
      dotA.setValue(0);
      dotB.setValue(0);
      dotC.setValue(0);
    };
  }, [isSending, dotA, dotB, dotC]);
  const nextMessageId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  useFocusEffect(
    useCallback(() => {
      loadSettings().then(setSettings);
      if (route.params?.prefillQuestion) {
        setInput(route.params.prefillQuestion);
      }
    }, [route.params?.prefillQuestion]),
  );

  const summaryTone = useMemo(() => (dangerScan ? getRiskColor(dangerScan.riskLevel) : colors.accentBlue), [colors.accentBlue, dangerScan]);

  const sendQuestion = async (question: string) => {
    if (!question.trim()) return;
    const trimmed = question.trim();
    const sensitiveSignals = detectSensitiveSendSignals(trimmed);
    if (sensitiveSignals.length > 0) {
      const shouldContinue = await confirmIntervention({
        title: "Possible sensitive data",
        message: `This could expose private information.\n\n${sensitiveSignals[0].title}: ${sensitiveSignals[0].detail}`,
        proceedText: "Send anyway",
      });
      if (!shouldContinue) return;
    }
    setError("");
    setIsSending(true);
    setInput("");
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMessages((prev) => [...prev, { id: `user-${nextMessageId()}`, role: "user", text: trimmed }]);

    const forceScan = mode === "suspicious";

    try {
      const shouldUseFollowUp =
        !!lastScanContext && !forceScan && !looksLikeNewScanContent(trimmed);

      if (shouldUseFollowUp && lastScanContext) {
        const answer = await fetchAssistantAnswer(trimmed, lastScanContext);
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${nextMessageId()}`,
            role: "assistant",
            text: answer,
            scan: lastScanContext,
          },
        ]);
        return;
      }

      // Run detection when forced or when the input clearly indicates a scan intent
      if (forceScan || looksLikeScanIntent(trimmed)) {
        const scanType = /https?:\/\/|www\./i.test(trimmed) ? "link" : "text";
        const scanPath = scanType === "link" ? "/scan/link" : "/scan/text";
        const payload = await postJson<Record<string, unknown>>(scanPath, { text: trimmed });
        const scan = normalizeScanResult(trimmed, payload, scanType);
        setLastScanContext(scan);
        void saveScanToHistory(scan, "assistant");

        const detailed = effectiveDetailedExplanations(subscription, settings.scamExplanations);

        const headline =
          scan.riskLevel === "high"
            ? "This is likely a phishing attempt"
            : scan.riskLevel === "medium"
              ? "This looks suspicious"
              : "This looks mostly safe";
        const why = scan.reasons.slice(0, detailed ? 3 : 1).map((item) => `• ${item}`).join("\n");
        const guidance = detailed
          ? [
              "• Do not click unknown links",
              "• Block sender if pressure or threats continue",
              "• Delete the message and report if needed",
              "• Verify through official channels only",
            ].join("\n")
          : ["• Pause before you act", "• Verify through an official channel you already trust"].join("\n");
        const intentSignals = detectManipulationSignals(scan.inputText, scan.reasons);
        const intentBlock = intentSignals.length
          ? `\n\nIntent signals detected:\n${intentSignals.map((s) => `• ${s}`).join("\n")}\n• This is context-aware analysis (manipulation patterns), not only signature matching.`
          : "";

        let body = `${headline}\n\nWhy it’s risky:\n${why}${intentBlock}\n\nWhat you should do:\n${guidance}`;
        if (scan.riskLevel === "high" && canUseIncidentProtection) {
          body += subscription.incidentProtection
            ? "\n\nIf you already sent money or shared info, open Incident Protection in Settings for recovery steps and dispute templates."
            : "\n\nIf you already lost money or shared secrets, enable Incident Protection in Settings for step-by-step recovery guidance.";
        }

        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${nextMessageId()}`,
            role: "assistant",
            text: body,
            scan,
          },
        ]);
        if (scan.riskLevel === "high") setDangerScan(scan);
        return;
      }

      const answer = await fetchGeneralChatAnswer(trimmed, lastScanContext);
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setMessages((prev) => [
        ...prev,
        { id: `assistant-${nextMessageId()}`, role: "assistant", text: answer },
      ]);
      return;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Assistant request failed");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Screen scroll={false}>
      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <View style={styles.assistantHeader}>
          <Animated.View
            style={[
              styles.avatarRing,
              {
                borderTopColor: colors.accentBlue,
                borderRightColor: colors.riskLow,
                borderBottomColor: colors.accentPurple,
                borderLeftColor: colors.riskMedium,
                transform: [{ rotate: avatarSpin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
              },
            ]}
          >
            <View style={[styles.avatarCore, { backgroundColor: colors.bgSecondary }]}>
              <View style={styles.avatarLogoWrap}>
                <Image source={logoSource} style={styles.avatarLogo} resizeMode="contain" />
              </View>
            </View>
          </Animated.View>
          <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Assistant</Text>
        </View>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Ask about threats, the app itself, or just chat — I switch context automatically.
        </Text>
      </View>
      <View style={[styles.modeRow, { backgroundColor: colors.bgSecondary }]}>
        <Pressable
          onPress={() => setMode("assistant")}
          style={[styles.modeBtn, mode === "assistant" && { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}
        >
          <Text style={{ color: mode === "assistant" ? colors.accentBlue : colors.textSecondary, fontWeight: "700" }}>Assistant</Text>
        </Pressable>
        <Pressable
          onPress={() => setMode("suspicious")}
          style={[styles.modeBtn, mode === "suspicious" && { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}
        >
          <Text style={{ color: mode === "suspicious" ? colors.riskHigh : colors.textSecondary, fontWeight: "700" }}>Detection</Text>
        </Pressable>
      </View>

      <View style={styles.quickRow}>
        {starterPrompts.map((prompt) => (
          <Pressable key={prompt} onPress={() => void sendQuestion(prompt)} style={[styles.pill, { backgroundColor: colors.bgSecondary }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{prompt}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => {
            setMessages([
              {
                id: `assistant-intro-${nextMessageId()}`,
                role: "assistant",
                text: "Fresh start. Paste a message or link and I’ll break it down clearly.",
              },
            ]);
            setDangerScan(null);
            setError("");
          }}
          style={[styles.pill, { backgroundColor: `${colors.accentBlue}14` }]}
        >
          <Text style={{ color: colors.accentBlue, fontWeight: "800" }}>New chat</Text>
        </Pressable>
      </View>

      <ScrollView
        style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow, flex: 1 }]}
        contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
        ref={(r) => { scrollRef.current = r; }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((m) => (
          <View key={m.id} style={{ alignItems: m.role === "assistant" ? "flex-start" : "flex-end" }}>
            <View
              style={[
                styles.bubble,
                { backgroundColor: m.role === "assistant" ? colors.bgSecondary : colors.accentBlue },
              ]}
            >
              <Text style={{ color: m.role === "assistant" ? colors.textPrimary : "#fff", lineHeight: 20 }}>{m.text}</Text>
              {m.role === "assistant" && m.scan?.tactics?.length ? <TacticChips tactics={m.scan.tactics} compact /> : null}
              {m.role === "assistant" && m.scan ? (
                <View style={styles.responseActions}>
                  <Pressable
                    onPress={() => {
                      const number = m.scan?.inputText.match(/\+?\d[\d\s-]{6,}/)?.[0];
                      if (number) {
                        nativeBlockCallerNumber(number);
                        Alert.alert("Blocked", `Future calls from ${number} will be blocked when live call screening is active.`);
                      } else {
                        Alert.alert("Block sender", "No clear sender number found in this message.");
                      }
                    }}
                    style={[styles.actionBtn, { borderColor: colors.border }]}
                  >
                    <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Block sender</Text>
                  </Pressable>
                  <Pressable onPress={() => void sendQuestion("I already clicked. What should I do now?")} style={[styles.actionBtn, { borderColor: colors.riskHigh }]}>
                    <Text style={{ color: colors.riskHigh, fontWeight: "800" }}>I already clicked</Text>
                  </Pressable>
                  <Pressable onPress={() => void sendQuestion(`Explain more about: ${m.scan?.inputText || ""}`)} style={[styles.actionBtn, { borderColor: colors.border }]}>
                    <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Explain more</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
        ))}
        {isSending ? (
          <View style={[styles.typing, { backgroundColor: colors.bgSecondary }]}>
            <View style={styles.typingDots}>
              <Animated.View style={[styles.dot, { backgroundColor: colors.riskLow, transform: [{ translateY: dotA }] }]} />
              <Animated.View style={[styles.dot, { backgroundColor: colors.riskLow, transform: [{ translateY: dotB }] }]} />
              <Animated.View style={[styles.dot, { backgroundColor: colors.riskLow, transform: [{ translateY: dotC }] }]} />
            </View>
            <Text style={{ color: colors.textSecondary }}>Analyzing...</Text>
          </View>
        ) : null}
      </ScrollView>
      {error ? <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>{error}</Text> : null}
      <View style={[styles.composerRow, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={mode === "suspicious" ? "Paste link or message to scan for risk..." : "Ask about scams, app features, or just say hi..."}
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgSecondary }]}
        />
        <Pressable
          onPress={() => void sendQuestion(input)}
          disabled={!input.trim() || isSending}
          style={[styles.send, { backgroundColor: colors.accentBlue }]}
        >
          <Text style={{ color: "#fff", fontWeight: "800" }}>Ask</Text>
        </Pressable>
      </View>
      <Modal visible={!!dangerScan} transparent animationType="fade" onRequestClose={() => setDangerScan(null)}>
        <View style={styles.scrim}>
          <View style={[styles.interrupt, { borderColor: colors.riskHigh, backgroundColor: colors.bg }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="warning" size={26} color={colors.riskHigh} />
              <Text style={{ color: colors.riskHigh, fontSize: 20, fontWeight: "900", flex: 1 }}>Stop — this looks like a scam.</Text>
            </View>
            <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Do not proceed.</Text>
            <Text style={{ color: colors.textSecondary }}>Promonize detected high-risk behavior and recommends immediate caution.</Text>
            {canUseIncidentProtection && dangerScan ? (
              <Pressable
                onPress={() => {
                  const focus = suggestPlaybookFromScan(dangerScan.inputText, dangerScan.reasons) ?? undefined;
                  setDangerScan(null);
                  nav.navigate("IncidentProtection", focus ? { focus } : undefined);
                }}
                style={[styles.actionBtn, { borderColor: colors.accentBlue, backgroundColor: `${colors.accentBlue}18`, alignSelf: "stretch" }]}
              >
                <Text style={{ color: colors.accentBlue, fontWeight: "800", textAlign: "center" }}>Open recovery guide</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setDangerScan(null)} style={[styles.actionBtn, { borderColor: colors.border, alignSelf: "stretch" }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: "700", textAlign: "center" }}>I understand</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { ...surfaceCardStyles.card },
  modeRow: { flexDirection: "row", borderRadius: layout.radiusPill, padding: 4, marginBottom: 6, gap: 4 },
  modeBtn: {
    flex: 1,
    borderRadius: layout.radiusPill,
    paddingVertical: 10,
    alignItems: "center",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  assistantHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  avatarRing: { width: 41, height: 41, borderRadius: 99, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  avatarCore: { width: 29, height: 29, borderRadius: 99, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarLogoWrap: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" },
  avatarLogo: { width: ASSISTANT_LOGO_SIZE, height: ASSISTANT_LOGO_SIZE },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "500" },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  pill: { borderRadius: layout.radiusPill, paddingVertical: 9, paddingHorizontal: 14 },
  bubble: {
    maxWidth: "90%",
    borderRadius: 16,
    padding: 12,
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  responseActions: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionBtn: { borderRadius: layout.radiusPill, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: "rgba(0,0,0,0.04)" },
  typing: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    borderRadius: 14,
    padding: 10,
  },
  typingDots: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 99 },
  input: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minWidth: "65%",
    minHeight: 46,
  },
  send: { borderRadius: layout.radiusPill, paddingHorizontal: 18, paddingVertical: 12 },
  composerRow: {
    ...surfaceCardStyles.card,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    padding: 10,
  },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 20 },
  interrupt: {
    borderWidth: layout.cardBorderStrong,
    borderRadius: layout.radiusCard,
    padding: 16,
    gap: 10,
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 7 },
    elevation: 7,
  },
});
