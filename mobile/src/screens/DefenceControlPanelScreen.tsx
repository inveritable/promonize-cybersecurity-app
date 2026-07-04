import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { SurfaceCard, surfaceStyles } from "../components/SurfaceCard";
import { useTheme } from "../context/ThemeContext";
import { platformCapabilityMatrix, platformCoverageHeadline } from "../lib/platformCapabilities";
import { fetchShieldStatus, getShieldPermissions, type ShieldPermissionState, type ShieldStatus } from "../lib/phoneShield";
import { defaultSettings, loadSettings, type ProtectionSettings } from "../lib/settings";
import type { RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type Nav = NativeStackNavigationProp<RootStackParamList>;

function flagLabel(on: boolean) {
  return on ? "On" : "Off";
}

export default function DefenceControlPanelScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const [settings, setSettings] = useState<ProtectionSettings>(defaultSettings);
  const [perms, setPerms] = useState<ShieldPermissionState>({
    sms: false,
    calls: false,
    notifications: false,
  });
  const [shieldStatus, setShieldStatus] = useState<ShieldStatus | null>(null);

  const refresh = useCallback(async () => {
    const [s, p, st] = await Promise.all([loadSettings(), getShieldPermissions(), fetchShieldStatus()]);
    setSettings(s);
    setPerms(p);
    setShieldStatus(st);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const caps = platformCapabilityMatrix();

  const openSettingsTab = () => {
    navigation.navigate("Main", { screen: "Settings" });
  };

  return (
    <Screen>
      <Text style={[styles.lead, { color: colors.textSecondary }]}>{platformCoverageHeadline()}</Text>

      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>Status</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>
          Live protection:{" "}
          <Text style={{ color: settings.liveProtectionEnabled ? colors.riskLow : colors.textMuted, fontWeight: "700" }}>
            {flagLabel(settings.liveProtectionEnabled)}
          </Text>
        </Text>
        {shieldStatus?.status ? (
          <Text style={[styles.rowLine, { color: colors.textSecondary }]}>
            Shield: <Text style={{ fontWeight: "700", color: colors.textPrimary }}>{shieldStatus.status}</Text>
          </Text>
        ) : null}
      </SurfaceCard>

      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>What’s enabled in the app</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Message monitoring: {flagLabel(settings.monitorMessages)}</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Clipboard hints: {flagLabel(settings.monitorClipboard)}</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Pre-action URL guard: {flagLabel(settings.osWideUrlGuard)}</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Notification guard: {flagLabel(settings.osWideNotificationGuard)}</Text>
        <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Always-on service: {flagLabel(settings.alwaysOnProtection)}</Text>
      </SurfaceCard>

      {Platform.OS === "android" ? (
        <SurfaceCard>
          <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>Device permissions</Text>
          <Text style={[styles.rowLine, { color: colors.textSecondary }]}>SMS: {flagLabel(perms.sms)}</Text>
          <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Calls / screening: {flagLabel(perms.calls)}</Text>
          <Text style={[styles.rowLine, { color: colors.textSecondary }]}>Notification access: {flagLabel(perms.notifications)}</Text>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            Missing items usually need Android system settings — use Settings → Live protection to open the right screens.
          </Text>
        </SurfaceCard>
      ) : null}

      <SurfaceCard>
        <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>What each system does</Text>
        {caps.map((cap) => (
          <View key={cap.id} style={styles.capBlock}>
            <Text style={[styles.capTitle, { color: colors.textPrimary }]}>{cap.title}</Text>
            <Text style={[styles.capBody, { color: colors.textSecondary }]}>{cap.description}</Text>
            {cap.caveat ? (
              <Text style={[styles.capCaveat, { color: colors.textMuted }]}>{cap.caveat}</Text>
            ) : null}
          </View>
        ))}
      </SurfaceCard>

      <Pressable
        onPress={openSettingsTab}
        style={[styles.cta, { backgroundColor: colors.bgSecondary }]}
        accessibilityRole="button"
        accessibilityLabel="Open settings to adjust protection"
      >
        <Text style={{ color: colors.accentBlue, fontWeight: "700" }}>Adjust in Settings</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 14, lineHeight: 21, marginBottom: 4 },
  rowLine: { fontSize: 14, lineHeight: 20 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 4 },
  capBlock: { gap: 4, marginTop: 10 },
  capTitle: { fontSize: 14, fontWeight: "700" },
  capBody: { fontSize: 13, lineHeight: 19 },
  capCaveat: { fontSize: 12, lineHeight: 17, fontStyle: "italic" },
  cta: {
    borderRadius: layout.radiusPill,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 24,
  },
});
