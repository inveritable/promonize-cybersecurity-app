import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Screen } from "../components/Screen";
import { SurfaceCard, surfaceStyles } from "../components/SurfaceCard";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import {
  getIncidentPlaybook,
  INCIDENT_PLAYBOOKS,
  type IncidentCategoryId,
  type IncidentPlaybook,
} from "../lib/incidentRecovery";
import type { RootStackParamList } from "../navigation/types";
import { layout } from "../theme/layoutTokens";

type Route = RouteProp<RootStackParamList, "IncidentProtection">;

function PlaybookPanel({
  playbook,
  expanded,
  onToggle,
}: {
  playbook: IncidentPlaybook;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const copyTemplate = async (subject: string, body: string) => {
    await Clipboard.setStringAsync(`Subject: ${subject}\n\n${body}`);
    Alert.alert("Copied", "Dispute template copied to clipboard. Fill in the [BRACKETS] before sending.");
  };

  return (
    <SurfaceCard style={{ gap: 10 }}>
      <Pressable onPress={onToggle} style={styles.playbookHeader} accessibilityRole="button">
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[surfaceStyles.sectionTitle, { color: colors.textPrimary }]}>{playbook.title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{playbook.subtitle}</Text>
        </View>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={22} color={colors.textMuted} />
      </Pressable>

      {expanded ? (
        <>
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Recovery checklist</Text>
          {playbook.steps.map((step) => {
            const done = checked[step.id];
            return (
              <Pressable
                key={step.id}
                onPress={() => setChecked((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
                style={[
                  styles.stepRow,
                  {
                    borderColor: step.urgent ? colors.riskHigh : colors.border,
                    backgroundColor: done ? `${colors.riskLow}12` : colors.bgSecondary,
                  },
                ]}
              >
                <Ionicons
                  name={done ? "checkmark-circle" : step.urgent ? "alert-circle" : "ellipse-outline"}
                  size={22}
                  color={done ? colors.riskLow : step.urgent ? colors.riskHigh : colors.textMuted}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}>{step.title}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>{step.detail}</Text>
                </View>
              </Pressable>
            );
          })}

          {playbook.disputes.length > 0 ? (
            <>
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 4 }]}>Dispute wording</Text>
              {playbook.disputes.map((tpl) => (
                <Pressable
                  key={tpl.id}
                  onPress={() => void copyTemplate(tpl.subject, tpl.body)}
                  style={[styles.templateRow, { borderColor: colors.border, backgroundColor: colors.bgSecondary }]}
                >
                  <Ionicons name="copy-outline" size={20} color={colors.accentBlue} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontWeight: "700", fontSize: 14 }}>{tpl.label}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>Tap to copy template</Text>
                  </View>
                </Pressable>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </SurfaceCard>
  );
}

export default function IncidentProtectionScreen() {
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const { subscription, canUseIncidentProtection, setIncidentProtection } = useSubscription();
  const initialFocus = route.params?.focus;
  const [expandedId, setExpandedId] = useState<IncidentCategoryId | null>(initialFocus ?? null);

  const focusedPlaybook = useMemo(
    () => (initialFocus ? getIncidentPlaybook(initialFocus) : null),
    [initialFocus],
  );

  if (!canUseIncidentProtection) {
    return (
      <Screen>
        <SurfaceCard>
          <Text style={{ color: colors.textSecondary, lineHeight: 22 }}>
            Recovery checklists and dispute templates are included with Premium. Upgrade to unlock step-by-step guidance
            if something goes wrong.
          </Text>
        </SurfaceCard>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text style={[styles.lead, { color: colors.textSecondary }]}>
        Step-by-step recovery if you already interacted with a scam. This is practical guidance, not legal advice.
      </Text>

      {!subscription.incidentProtection ? (
        <SurfaceCard>
          <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Enable recovery tools</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 21 }}>
            Turn on Incident Protection in Settings to keep checklists handy after a high-risk alert.
          </Text>
          <Pressable
            onPress={() => void setIncidentProtection(true)}
            style={[styles.enableBtn, { backgroundColor: colors.accentBlue }]}
          >
            <Text style={{ color: "#fff", fontWeight: "800" }}>Enable now</Text>
          </Pressable>
        </SurfaceCard>
      ) : null}

      {focusedPlaybook ? (
        <SurfaceCard>
          <Text style={{ color: colors.accentBlue, fontWeight: "700", fontSize: 13 }}>Suggested for your scan</Text>
          <Text style={{ color: colors.textPrimary, fontWeight: "800", fontSize: 16 }}>{focusedPlaybook.title}</Text>
        </SurfaceCard>
      ) : null}

      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {INCIDENT_PLAYBOOKS.map((playbook) => (
          <PlaybookPanel
            key={playbook.id}
            playbook={playbook}
            expanded={expandedId === playbook.id}
            onToggle={() => setExpandedId((cur) => (cur === playbook.id ? null : playbook.id))}
          />
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 15, lineHeight: 22, fontWeight: "500", marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase" },
  playbookHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  stepRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: layout.radiusInner,
    padding: 12,
  },
  templateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: layout.radiusInner,
    padding: 12,
  },
  enableBtn: {
    alignSelf: "flex-start",
    borderRadius: layout.radiusPill,
    paddingVertical: 12,
    paddingHorizontal: 18,
    marginTop: 4,
  },
});
