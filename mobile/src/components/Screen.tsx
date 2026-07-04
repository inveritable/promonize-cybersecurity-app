import { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";

type Props = {
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  includeTopInset?: boolean;
};

export function Screen({ children, scroll = true, contentStyle, includeTopInset = true }: Props) {
  const { colors } = useTheme();
  const safeEdges: ("top" | "left" | "right" | "bottom")[] = includeTopInset
    ? ["top", "left", "right"]
    : ["left", "right"];
  // Airy off-white surface (NordVPN-style); cards sit on top in white.
  if (scroll) {
    return (
      <SafeAreaView edges={safeEdges} style={[styles.safe, { backgroundColor: colors.bgSecondary }]}>
        <ScrollView contentContainerStyle={[styles.content, contentStyle]}>{children}</ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView edges={safeEdges} style={[styles.safe, { backgroundColor: colors.bgSecondary }]}>
      <View style={[styles.contentNoScroll, contentStyle]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 18,
  },
  contentNoScroll: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 18,
  },
});
