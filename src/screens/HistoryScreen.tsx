import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { PrimaryButton } from "../components/Buttons";
import { surfaceCardStyles, surfaceStyles } from "../components/SurfaceCard";
import { useTheme } from "../context/ThemeContext";
import {
  AnalysisResult,
  clearHistoryOnServer,
  deleteHistoryItemFromServer,
  getRiskColor,
  loadHistoryFromSources,
  overwriteHistory,
} from "../lib/analysis";
import type { MainTabParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type FilterType = "all" | "safe" | "suspicious" | "dangerous";
type TabNav = BottomTabNavigationProp<MainTabParamList>;

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

export default function HistoryScreen() {
  const nav = useNavigation<TabNav>();
  const { colors } = useTheme();
  const [history, setHistory] = useState<AnalysisResult[]>([]);
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");
  const fillAnim = useRef(new Animated.Value(0)).current;
  const listAnim = useRef(new Animated.Value(0)).current;

  const refresh = useCallback(async () => {
    setHistory(await loadHistoryFromSources());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const clearAll = () => {
    Alert.alert("Clear all history?", "This will remove local and server history.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          void overwriteHistory([]);
          void clearHistoryOnServer();
          setHistory([]);
        },
      },
    ]);
  };

  const deleteItem = (id: string) => {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    void overwriteHistory(next);
    void deleteHistoryItemFromServer(id);
  };

  const filtered = useMemo(() => {
    if (activeFilter === "all") return history;
    if (activeFilter === "safe") return history.filter((item) => item.riskLevel === "low");
    if (activeFilter === "suspicious") return history.filter((item) => item.riskLevel === "medium");
    return history.filter((item) => item.riskLevel === "high");
  }, [activeFilter, history]);

  const weeklyCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return history.filter((item) => item.timestamp.getTime() >= sevenDaysAgo).length;
  }, [history]);

  const deliveryCount = useMemo(
    () =>
      history.filter((item) => {
        const text = `${item.inputText} ${item.reasons.join(" ")}`.toLowerCase();
        return text.includes("delivery") || text.includes("package") || text.includes("courier");
      }).length,
    [history],
  );

  const jobCount = useMemo(
    () =>
      history.filter((item) => {
        const text = `${item.inputText} ${item.reasons.join(" ")}`.toLowerCase();
        return text.includes("job") || text.includes("hiring") || text.includes("recruiter");
      }).length,
    [history],
  );

  const blockedToday = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return history.filter((item) => item.timestamp.getTime() >= start.getTime() && item.riskLevel === "high").length;
  }, [history]);

  const trend = useMemo(() => {
    const now = Date.now();
    const last7Start = now - 7 * 24 * 60 * 60 * 1000;
    const prev7Start = now - 14 * 24 * 60 * 60 * 1000;
    const last7 = history.filter((item) => item.timestamp.getTime() >= last7Start && item.riskLevel !== "low").length;
    const prev7 = history.filter((item) => item.timestamp.getTime() >= prev7Start && item.timestamp.getTime() < last7Start && item.riskLevel !== "low").length;
    if (last7 > prev7) return "increasing";
    if (last7 < prev7) return "decreasing";
    return "steady";
  }, [history]);

  const dominantPattern = useMemo(() => {
    if (deliveryCount >= jobCount && deliveryCount > 0) return "delivery scams";
    if (jobCount > deliveryCount && jobCount > 0) return "job scams";
    return "general social engineering";
  }, [deliveryCount, jobCount]);

  useEffect(() => {
    fillAnim.setValue(0);
    listAnim.setValue(0);
    Animated.parallel([
      Animated.timing(fillAnim, { toValue: 1, duration: 1000, useNativeDriver: false }),
      Animated.timing(listAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]).start();
  }, [activeFilter, fillAnim, listAnim, history.length]);

  return (
    <Screen>
      <View style={styles.row}>
        <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Recent scans</Text>
        {history.length > 0 ? (
          <Pressable onPress={clearAll} style={[styles.badge, { backgroundColor: colors.riskHigh }]}>
            <Text style={{ color: "#fff", fontWeight: "700" }}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 18 }}>
          You analyzed {weeklyCount} item{weeklyCount === 1 ? "" : "s"} this week
        </Text>
        <Text style={{ color: colors.textSecondary }}>Delivery scams: {deliveryCount}{"\n"}Job scams: {jobCount}</Text>
        <View style={[styles.breakdownTrack, { backgroundColor: colors.bgSecondary }]}>
          <Animated.View
            style={[
              styles.deliveryFill,
              { backgroundColor: colors.accentBlue },
              { width: fillAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${Math.max(10, Math.min(100, (deliveryCount / Math.max(1, weeklyCount)) * 100))}%`] }) },
            ]}
          />
          <Animated.View
            style={[
              styles.jobFill,
              { backgroundColor: colors.accentPurple },
              { width: fillAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${Math.max(6, Math.min(100, (jobCount / Math.max(1, weeklyCount)) * 100))}%`] }) },
            ]}
          />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 18 }}>Risk timeline</Text>
        <Text style={{ color: colors.textSecondary }}>Today: {blockedToday} high-risk attempt{blockedToday === 1 ? "" : "s"} blocked</Text>
        <Text style={{ color: colors.textSecondary }}>Pattern: {dominantPattern}</Text>
        <Text
          style={{
            color: trend === "increasing" ? colors.riskHigh : trend === "decreasing" ? colors.riskLow : colors.riskMedium,
            fontWeight: "700",
          }}
        >
          Risk trend: {trend}
        </Text>
      </View>

      <View style={styles.row}>
        {(["all", "safe", "suspicious", "dangerous"] as const).map((filter) => (
          <Pressable
            key={filter}
            onPress={() => setActiveFilter(filter)}
            style={[
              styles.badge,
              {
                backgroundColor: activeFilter === filter ? colors.accentBlue : colors.bgSecondary,
                shadowColor: activeFilter === filter ? colors.accentBlue : colors.shadow,
                shadowOpacity: activeFilter === filter ? 0.32 : 0.08,
                shadowRadius: activeFilter === filter ? 10 : 4,
                elevation: activeFilter === filter ? 4 : 1,
              },
            ]}
          >
            <Text style={{ color: activeFilter === filter ? "#fff" : colors.textPrimary, fontWeight: "700" }}>{filter}</Text>
          </Pressable>
        ))}
      </View>

      {filtered.length === 0 ? (
        <View style={[styles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow, alignItems: "center", gap: 12, paddingVertical: 24 }]}>
          <Ionicons name="albums-outline" size={40} color={colors.textMuted} />
          <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 18, textAlign: "center" }}>No memories yet</Text>
          <Text style={{ color: colors.textSecondary, textAlign: "center", lineHeight: 20, paddingHorizontal: 8 }}>
            Run a scan from Home — links and messages you check will show up here.
          </Text>
          <PrimaryButton label="Go to Home" onPress={() => nav.navigate("Home")} />
        </View>
      ) : (
        filtered.map((item, index) => (
          <Animated.View
            key={`${item.id}-${item.timestamp.getTime()}-${index}`}
            style={[
              styles.card,
              {
                backgroundColor: colors.cardBg,
                shadowColor: colors.shadow,
                opacity: listAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 1],
                }),
                transform: [
                  {
                    translateY: listAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [14 + index * 5, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.riskEdge, { backgroundColor: getRiskColor(item.riskLevel), shadowColor: getRiskColor(item.riskLevel) }]} />
            <View style={styles.row}>
              <Text style={{ color: getRiskColor(item.riskLevel), fontWeight: "800", fontSize: 17 }}>{item.verdict}</Text>
              <Pressable onPress={() => deleteItem(item.id)} style={[styles.badge, { backgroundColor: colors.riskHigh }]}>
                <Text style={{ color: "#fff", fontWeight: "700" }}>Delete</Text>
              </Pressable>
            </View>
            <Text style={{ color: colors.textSecondary }} numberOfLines={2}>
              {item.inputText}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "700" }}>
              Type: {item.scanType === "link" ? "Link" : "Message"} • Risk: {item.riskLevel}
            </Text>
            <Text style={{ color: colors.textSecondary }}>{formatDate(item.timestamp)}</Text>
          </Animated.View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  badge: { borderRadius: layout.radiusPill, paddingVertical: 8, paddingHorizontal: 14 },
  breakdownTrack: { height: 10, borderRadius: 99, overflow: "hidden", marginTop: 6, backgroundColor: "rgba(0,0,0,0.06)" },
  deliveryFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  jobFill: { position: "absolute", left: 0, top: 0, bottom: 0, opacity: 0.78 },
  card: { ...surfaceCardStyles.card },
  riskEdge: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, shadowOpacity: 0.5, shadowRadius: 7 },
});
