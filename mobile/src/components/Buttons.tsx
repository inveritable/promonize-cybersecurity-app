import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../context/ThemeContext";
import { fonts } from "../theme/typography";

const PILL_HEIGHT = 56;
const PILL_RADIUS = 999;

type BaseProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Optional leading element (e.g. an icon). */
  leading?: React.ReactNode;
};

/** Full-width gradient accent pill with a soft colored glow — the primary CTA. */
export function PrimaryButton({ label, onPress, disabled, loading, style, leading }: BaseProps) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.pill,
        styles.primaryShadow,
        { shadowColor: colors.accentBlue, opacity: inactive ? 0.45 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] },
        style,
      ]}
    >
      <LinearGradient
        colors={[colors.accentBlue, colors.accentPurple]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[StyleSheet.absoluteFill, styles.gradientFill]}
      />
      {loading ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <View style={styles.inner}>
          {leading}
          <Text style={[styles.label, { color: "#fff" }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Full-width outlined pill on a light surface — secondary action. */
export function SecondaryButton({ label, onPress, disabled, loading, style, leading }: BaseProps) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.pill,
        styles.outlined,
        { backgroundColor: colors.cardBg, borderColor: colors.border, opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.textPrimary} />
      ) : (
        <View style={styles.inner}>
          {leading}
          <Text style={[styles.label, { color: colors.textPrimary, fontWeight: "700" }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Centered text-only action in the accent color — tertiary link. */
export function LinkButton({ label, onPress, disabled, style }: Omit<BaseProps, "loading" | "leading">) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.link, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }, style]}
    >
      <Text style={[styles.label, { color: colors.accentBlue, fontWeight: "700" }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: PILL_HEIGHT,
    borderRadius: PILL_RADIUS,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    overflow: "visible",
  },
  primaryShadow: {
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  gradientFill: { borderRadius: PILL_RADIUS },
  outlined: { borderWidth: 1 },
  inner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  label: { fontSize: 16, fontFamily: fonts.semibold, letterSpacing: 0.15 },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingVertical: 8 },
});
