import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { Screen } from "../components/Screen";
import { layout } from "../theme/layoutTokens";
import { TacticChips } from "../components/TacticChips";
import { useTheme } from "../context/ThemeContext";
import {
  AnalysisResult,
  getRiskColor,
  normalizeScanResult,
  postJson,
  saveScanToHistory,
  ScanType,
} from "../lib/analysis";
import type { MainTabParamList } from "../navigation/types";

type ScannerRoute = RouteProp<MainTabParamList, "Scanner">;

export default function ScannerScreen() {
  const { colors } = useTheme();
  const route = useRoute<ScannerRoute>();

  const [scanType, setScanType] = useState<ScanType>(route.params?.initialScanType === "link" ? "link" : "text");
  const [inputText, setInputText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");

  const ring = useSharedValue(0);
  const sweep = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.initialScanType === "text" || route.params?.initialScanType === "link") {
        setScanType(route.params.initialScanType);
      }
    }, [route.params?.initialScanType]),
  );

  useEffect(() => {
    if (isAnalyzing) {
      ring.value = withRepeat(
        withSequence(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) }), withTiming(0, { duration: 700, easing: Easing.inOut(Easing.ease) })),
        -1,
        false,
      );
      sweep.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(ring);
      cancelAnimation(sweep);
      ring.value = 0;
      sweep.value = 0;
    }
    return () => {
      cancelAnimation(ring);
      cancelAnimation(sweep);
    };
  }, [isAnalyzing, ring, sweep]);

  const ringOuterStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + ring.value * 0.45,
    transform: [{ scale: 1 + ring.value * 0.08 }],
  }));

  const ringInnerStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + (1 - ring.value) * 0.5,
    transform: [{ scale: 1.04 - ring.value * 0.06 }],
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${sweep.value * 360}deg` }],
  }));

  const placeholder = useMemo(
    () =>
      scanType === "link"
        ? "https://example.com/verify-account"
        : "Your package is delayed, click here to confirm your address...",
    [scanType],
  );

  const analyze = async () => {
    if (!inputText.trim()) return;
    setIsAnalyzing(true);
    setError("");
    setResult(null);

    try {
      const endpoint = scanType === "link" ? "/scan/link" : "/scan/text";
      const payload = await postJson<Record<string, unknown>>(endpoint, { text: inputText.trim() });
      const scan = normalizeScanResult(inputText.trim(), payload, scanType);
      await saveScanToHistory(scan, "scanner");
      setResult(scan);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not analyze right now.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <Screen>
      <Text style={[styles.title, { color: colors.textPrimary }]}>Scanner</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Manual analysis tools. Paste suspicious text or links and scan instantly.
      </Text>

      <View style={styles.segmentRow}>
        {(["text", "link"] as const).map((type) => {
          const active = scanType === type;
          return (
            <Pressable
              key={type}
              onPress={() => setScanType(type)}
              style={[
                styles.segment,
                {
                  borderColor: active ? colors.accentBlue : colors.border,
                  backgroundColor: active ? colors.accentBlue : colors.cardBg,
                },
              ]}
            >
              <Text style={{ color: active ? "#fff" : colors.textPrimary, fontWeight: "800" }}>
                {type === "text" ? "Text Scan" : "Link Scan"}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>{scanType === "text" ? "Text Scan" : "Link Scan"}</Text>
        <TextInput
          value={inputText}
          onChangeText={setInputText}
          multiline
          numberOfLines={5}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.bg }]}
          autoCapitalize="none"
          editable={!isAnalyzing}
        />

        <View style={styles.scanArea}>
          <Pressable
            onPress={analyze}
            disabled={isAnalyzing || !inputText.trim()}
            style={[styles.primary, { backgroundColor: colors.accentBlue, opacity: isAnalyzing || !inputText.trim() ? 0.65 : 1 }]}
          >
            {isAnalyzing ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Scan Now</Text>}
          </Pressable>

          {isAnalyzing ? (
            <View style={styles.scanOverlay} pointerEvents="none">
              <Animated.View style={[styles.ringOuter, { borderColor: colors.accentBlue }, ringOuterStyle]} />
              <Animated.View style={[styles.ringInner, { borderColor: colors.accentPurple }, ringInnerStyle]} />
              <Animated.View style={[styles.sweepWrap, sweepStyle]}>
                <View style={[styles.sweepRay, { backgroundColor: colors.accentBlue }]} />
              </Animated.View>
              <Text style={[styles.scanningLabel, { color: colors.textPrimary }]}>Scanning…</Text>
              <Text style={[styles.scanningHint, { color: colors.textSecondary }]}>Checking patterns and risk signals</Text>
            </View>
          ) : null}
        </View>
      </View>

      {error ? <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>{error}</Text> : null}

      {result ? (
        <View style={[styles.card, { borderColor: getRiskColor(result.riskLevel), backgroundColor: colors.cardBg }]}>
          <Text style={[styles.resultTitle, { color: getRiskColor(result.riskLevel) }]}>
            {result.verdict} ({result.riskPercentage}%)
          </Text>
          <Text style={{ color: colors.textSecondary, fontWeight: "600" }}>Key red flags:</Text>
          {result.reasons.slice(0, 4).map((reason) => (
            <Text key={reason} style={{ color: colors.textSecondary }}>
              • {reason}
            </Text>
          ))}
          <TacticChips tactics={result.tactics} />
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>What to do next: {result.action}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: "800" },
  subtitle: { fontSize: 14, lineHeight: 20, fontWeight: "500" },
  segmentRow: { flexDirection: "row", gap: 10 },
  segment: { flex: 1, borderWidth: layout.cardBorderStrong, borderRadius: layout.radiusInner, alignItems: "center", paddingVertical: 10 },
  card: { borderWidth: layout.cardBorderStrong, borderRadius: layout.radiusCard, padding: 12, gap: 10 },
  label: { fontSize: 13, fontWeight: "700" },
  input: { minHeight: 120, borderWidth: layout.cardBorder, borderRadius: layout.radiusInner, padding: 10, textAlignVertical: "top" },
  scanArea: { position: "relative", minHeight: 120, justifyContent: "center" },
  primary: { borderRadius: layout.radiusInner, alignItems: "center", paddingVertical: 12 },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  scanOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  ringOuter: {
    position: "absolute",
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
  },
  ringInner: {
    position: "absolute",
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
  },
  sweepWrap: {
    position: "absolute",
    width: 72,
    height: 72,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  sweepRay: {
    width: 3,
    height: 32,
    borderRadius: 2,
    opacity: 0.85,
  },
  scanningLabel: { marginTop: 72, fontSize: 16, fontWeight: "800" },
  scanningHint: { marginTop: 4, fontSize: 12, fontWeight: "600" },
  resultTitle: { fontSize: 20, fontWeight: "900" },
});
