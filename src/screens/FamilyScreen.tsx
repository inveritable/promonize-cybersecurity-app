import { useFocusEffect } from "@react-navigation/native";
import * as Clipboard from "expo-clipboard";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { PaywallModal } from "../components/PaywallModal";
import { Screen } from "../components/Screen";
import { SurfaceCard, surfaceStyles } from "../components/SurfaceCard";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useTheme } from "../context/ThemeContext";
import {
  ensureHousehold,
  getHousehold,
  joinHousehold,
  leaveHousehold,
  removeHouseholdMember,
  type Household,
} from "../lib/household";
import { layout } from "../theme/layoutTokens";

export default function FamilyScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { subscription, refresh: refreshSubscription } = useSubscription();
  const [household, setHousehold] = useState<Household | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [paywallVisible, setPaywallVisible] = useState(false);

  const isFamilyOwner = subscription.plan === "family";

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const hh = await getHousehold();
      setHousehold(hh);
    } catch {
      setHousehold(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const withBusy = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      Alert.alert("Family plan", error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const onCreateHousehold = () =>
    withBusy(async () => {
      await ensureHousehold();
      await reload();
    });

  const onCopyCode = async (code: string) => {
    await Clipboard.setStringAsync(code);
    Alert.alert("Copied", "Invite code copied to clipboard.");
  };

  const onShareCode = async (code: string) => {
    try {
      await Share.share({ message: `Join my Promonize Family plan with code ${code}. Download Promonize, then enter the code in Settings → Family.` });
    } catch {
      /* user dismissed share sheet */
    }
  };

  const onJoin = () =>
    withBusy(async () => {
      const code = joinCode.trim();
      if (code.length < 4) {
        throw new Error("Enter the invite code your family owner shared.");
      }
      await joinHousehold(code);
      setJoinCode("");
      await Promise.all([reload(), refreshSubscription()]);
      Alert.alert("Joined", "You're now on the Family plan. Premium protection is unlocked.");
    });

  const onLeave = () =>
    withBusy(async () => {
      await leaveHousehold();
      await Promise.all([reload(), refreshSubscription()]);
    });

  const confirmLeave = () => {
    Alert.alert("Leave family plan?", "You'll lose Premium protection unlocked by this plan.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => void onLeave() },
    ]);
  };

  const onRemoveMember = (userId: string, email: string | null) => {
    Alert.alert("Remove member?", `${email ?? "This member"} will lose Family protection.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          void withBusy(async () => {
            await removeHouseholdMember(userId);
            await reload();
          }),
      },
    ]);
  };

  const onUpgrade = () => setPaywallVisible(true);

  const cardProps = { style: { marginBottom: 0 } as const };

  return (
    <Screen>
      <Text style={[surfaceStyles.pageTitle, { color: colors.textPrimary }]}>Family plan</Text>

      {loading ? (
        <ActivityIndicator color={colors.accentBlue} style={{ marginTop: 24 }} />
      ) : household ? (
        household.isOwner ? (
          <>
            <SurfaceCard {...cardProps}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Invite your family</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                Share this code. Anyone who enters it gets Premium-level protection under your plan
                ({household.members.length} of {household.maxSeats} seats used).
              </Text>
              {household.inviteCode ? (
                <View style={[styles.codeBox, { borderColor: colors.accentBlue, backgroundColor: colors.bgSecondary }]}>
                  <Text style={[styles.code, { color: colors.textPrimary }]}>{household.inviteCode}</Text>
                </View>
              ) : null}
              <View style={styles.rowButtons}>
                <Pressable
                  onPress={() => household.inviteCode && void onCopyCode(household.inviteCode)}
                  style={[styles.btn, { borderColor: colors.border, backgroundColor: colors.bgSecondary }]}
                >
                  <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>Copy code</Text>
                </Pressable>
                <Pressable
                  onPress={() => household.inviteCode && void onShareCode(household.inviteCode)}
                  style={[styles.btn, { borderColor: colors.accentBlue, backgroundColor: colors.accentBlue }]}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>Share invite</Text>
                </Pressable>
              </View>
            </SurfaceCard>

            <SurfaceCard {...cardProps}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Members</Text>
              {household.members.map((m) => (
                <View key={m.userId} style={styles.memberRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>
                      {m.email ?? "Member"}
                      {m.userId === user?.id ? " (you)" : ""}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{m.role === "owner" ? "Owner" : "Member"}</Text>
                  </View>
                  {m.role !== "owner" ? (
                    <Pressable onPress={() => onRemoveMember(m.userId, m.email)} disabled={busy}>
                      <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </SurfaceCard>
          </>
        ) : (
          <SurfaceCard {...cardProps}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>You're on a Family plan</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
              {household.members.find((m) => m.role === "owner")?.email
                ? `Shared by ${household.members.find((m) => m.role === "owner")?.email}.`
                : "Shared by your family owner."}{" "}
              Premium protection is unlocked while this plan is active.
            </Text>
            <Pressable
              onPress={confirmLeave}
              disabled={busy}
              style={[styles.btn, { borderColor: colors.border, backgroundColor: colors.bgSecondary, alignSelf: "flex-start" }]}
            >
              <Text style={{ color: colors.riskHigh, fontWeight: "700" }}>Leave family plan</Text>
            </Pressable>
          </SurfaceCard>
        )
      ) : isFamilyOwner ? (
        <SurfaceCard {...cardProps}>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Set up your family</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
            Create your household to get an invite code and share protection with up to 3 people.
          </Text>
          <Pressable
            onPress={() => void onCreateHousehold()}
            disabled={busy}
            style={[styles.btn, { borderColor: colors.accentBlue, backgroundColor: colors.accentBlue, alignSelf: "flex-start" }]}
          >
            <Text style={{ color: "#fff", fontWeight: "800" }}>Create family plan</Text>
          </Pressable>
        </SurfaceCard>
      ) : (
        <SurfaceCard {...cardProps}>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Get Family protection</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
            The Family plan covers up to 3 people under one subscription. Upgrade to become the owner, or join an existing
            plan with an invite code below.
          </Text>
          <Pressable
            onPress={onUpgrade}
            disabled={busy}
            style={[styles.btn, { borderColor: colors.accentBlue, backgroundColor: colors.accentBlue, alignSelf: "flex-start" }]}
          >
            <Text style={{ color: "#fff", fontWeight: "800" }}>See plans</Text>
          </Pressable>
        </SurfaceCard>
      )}

      {/* Join section: available to anyone not already in a household. */}
      {!loading && !household ? (
        <SurfaceCard {...cardProps}>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Have an invite code?</Text>
          <TextInput
            value={joinCode}
            onChangeText={(t) => setJoinCode(t.toUpperCase())}
            placeholder="Enter code (e.g. 8F2A1C)"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[styles.input, { borderColor: colors.border, color: colors.textPrimary, backgroundColor: colors.bgSecondary }]}
          />
          <Pressable
            onPress={() => void onJoin()}
            disabled={busy}
            style={[styles.btn, { borderColor: colors.accentBlue, backgroundColor: colors.bgSecondary, alignSelf: "flex-start" }]}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: "800" }}>Join family plan</Text>
          </Pressable>
        </SurfaceCard>
      ) : null}

      {busy ? <ActivityIndicator color={colors.accentBlue} /> : null}

      <PaywallModal
        visible={paywallVisible}
        onClose={() => setPaywallVisible(false)}
        onPurchased={() => void Promise.all([reload(), refreshSubscription()])}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  codeBox: {
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
  },
  code: { fontSize: 26, fontWeight: "800", letterSpacing: 6 },
  rowButtons: { flexDirection: "row", gap: 10 },
  btn: {
    borderRadius: layout.radiusPill,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 1,
  },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  input: {
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 14,
    fontSize: 16,
    letterSpacing: 2,
  },
});
