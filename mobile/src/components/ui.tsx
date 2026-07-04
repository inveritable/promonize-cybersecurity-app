import { forwardRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { fonts, typeScale } from "../theme/typography";

/** Large page title (NordVPN-style bold heading). */
export function ScreenTitle({ children, style, center }: { children: React.ReactNode; style?: StyleProp<TextStyle>; center?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[styles.title, { color: colors.textPrimary }, center && styles.center, style]}>{children}</Text>;
}

/** Uppercase muted eyebrow used above sections. */
export function SectionLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text style={[styles.sectionLabel, { color: colors.textMuted }, style]}>{children}</Text>;
}

/** White rounded card on the off-white surface. */
export function Card({
  children,
  style,
  accent,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Highlight the card with the accent border. */
  accent?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.cardBg,
          borderWidth: accent ? 2 : 0,
          borderColor: accent ? colors.accentBlue : "transparent",
          shadowColor: colors.shadow,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type InputProps = TextInputProps & { label?: string };

/** Rounded, soft-bordered text field with focus-accent ring. */
export const Input = forwardRef<TextInput, InputProps>(function Input({ label, style, onFocus, onBlur, ...rest }, ref) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6, alignSelf: "stretch" }}>
      {label ? <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{label}</Text> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={colors.textMuted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            color: colors.textPrimary,
            backgroundColor: colors.cardBg,
            borderColor: focused ? colors.accentBlue : colors.border,
          },
          style,
        ]}
        {...rest}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  title: { ...typeScale.display, fontFamily: fonts.semibold },
  center: { textAlign: "center" },
  sectionLabel: { fontSize: 11, fontFamily: fonts.semibold, letterSpacing: 1, textTransform: "uppercase" },
  card: {
    borderRadius: 22,
    padding: 18,
    gap: 10,
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  inputLabel: { fontSize: 13, fontFamily: fonts.medium },
  input: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16, fontFamily: fonts.regular },
});
