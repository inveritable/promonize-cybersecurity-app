import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";
import { layout } from "../theme/layoutTokens";

/** Floating pill background for the bottom tab bar (CaBank / premium banking feel). */
export function PremiumTabBarBackground() {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.bg,
        {
          backgroundColor: colors.cardBg,
          shadowColor: colors.shadow,
          borderColor: colors.border,
        },
      ]}
    />
  );
}

/** Home-indicator spacing from design reference (375×34 artboard). */
export function usePremiumTabBarMetrics() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 10);
  const barHeight = 62;
  const floatGap = 12;
  const totalOccupied = barHeight + bottomInset + floatGap + 8;

  return {
    bottomInset,
    barHeight,
    floatGap,
    totalOccupied,
    tabBarStyle: {
      position: "absolute" as const,
      left: 18,
      right: 18,
      bottom: bottomInset,
      height: barHeight,
      borderTopWidth: 0,
      backgroundColor: "transparent" as const,
      elevation: 0,
      paddingTop: 4,
      paddingBottom: 4,
    },
  };
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    borderRadius: layout.radiusCard + 4,
    borderWidth: 1,
    shadowOpacity: 0.14,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
});
