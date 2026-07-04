import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { layout } from "../theme/layoutTokens";
import type { MainTabParamList } from "../navigation/types";

type TabName = Extract<keyof MainTabParamList, "Home" | "Assistant" | "History" | "Settings">;

/** Filled when active, outline when idle — Nord/Norton-style tab glyphs. */
const TAB_ICONS: Record<TabName, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
  Home: { active: "shield-checkmark", inactive: "shield-checkmark-outline" },
  Assistant: { active: "chatbubbles", inactive: "chatbubbles-outline" },
  History: { active: "pulse", inactive: "pulse-outline" },
  Settings: { active: "settings", inactive: "settings-outline" },
};

type Props = {
  name: TabName;
  focused: boolean;
  color: string;
};

export function TabBarIcon({ name, focused, color }: Props) {
  const { colors } = useTheme();
  const icons = TAB_ICONS[name];

  return (
    <View
      style={[
        styles.wrap,
        focused && {
          backgroundColor: `${colors.accentBlue}12`,
        },
      ]}
    >
      <Ionicons name={focused ? icons.active : icons.inactive} size={focused ? 24 : 22} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 48,
    height: 32,
    borderRadius: layout.radiusPill,
    alignItems: "center",
    justifyContent: "center",
  },
});
