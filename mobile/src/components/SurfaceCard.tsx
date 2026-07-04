import { StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { layout } from "../theme/layoutTokens";
import { fonts, typeScale } from "../theme/typography";

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Borderless elevated card — matches Home dashboard surfaces. */
export function SurfaceCard({ children, style }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[surfaceCardStyles.card, { backgroundColor: colors.cardBg, shadowColor: colors.shadow }, style]}>
      {children}
    </View>
  );
}

export const surfaceCardStyles = StyleSheet.create({
  card: {
    borderRadius: layout.radiusCard,
    padding: 20,
    gap: 14,
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    overflow: "hidden",
  },
});

export const surfaceStyles = StyleSheet.create({
  pageTitle: { ...typeScale.title, fontFamily: fonts.semibold },
  sectionTitle: { ...typeScale.section, fontFamily: fonts.semibold },
  sectionHint: { ...typeScale.caption, fontFamily: fonts.regular },
  listRow: {
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  pillLink: {
    borderRadius: layout.radiusPill,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});

const styles = StyleSheet.create({});
