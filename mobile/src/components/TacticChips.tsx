import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../context/ThemeContext";
import type { ScamTactic } from "../lib/scamTactics";

type Props = {
  tactics: ScamTactic[];
  /** Smaller label for tight layouts (e.g. chat bubbles). */
  compact?: boolean;
};

export function TacticChips({ tactics, compact }: Props) {
  const { colors } = useTheme();
  if (!tactics?.length) return null;

  return (
    <View style={styles.wrap}>
      {!compact ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Why it can feel real</Text>
      ) : (
        <Text style={[styles.caption, { color: colors.textSecondary, fontSize: 11 }]}>Patterns spotted</Text>
      )}
      <View style={styles.row}>
        {tactics.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => {
              if (t.hint) Alert.alert(t.label, t.hint);
              else Alert.alert(t.label, "Tap a scan result for more detail, or ask the Assistant.");
            }}
            style={[styles.chip, { borderColor: colors.accentBlue, backgroundColor: colors.bgSecondary }]}
            accessibilityRole="button"
            accessibilityLabel={`${t.label}. Double tap for tip.`}
          >
            <Text style={{ color: colors.accentBlue, fontWeight: "700", fontSize: compact ? 11 : 12 }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: 4 },
  caption: { fontSize: 12, fontWeight: "600", letterSpacing: 0.2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1.5,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
});
