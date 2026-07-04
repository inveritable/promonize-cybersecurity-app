import { Ionicons } from "@expo/vector-icons";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinkButton, PrimaryButton, SecondaryButton } from "../components/Buttons";
import { useOnboardingGate } from "../context/OnboardingGateContext";
import { useTheme } from "../context/ThemeContext";
import { recordOnboardingCompleted } from "../lib/behaviorEvents";
import { completeOnboarding } from "../lib/onboarding";
import { RootStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

type QuizAnswers = {
  monitorsAutomatically: boolean | null;
  hadSecurityIncident: boolean | null;
  knowsRealtimePosture: boolean | null;
};

const INITIAL_ANSWERS: QuizAnswers = {
  monitorsAutomatically: null,
  hadSecurityIncident: null,
  knowsRealtimePosture: null,
};

/** Steps: intro, 3 questions, gap, value, positioning, metrics, saveProfile, conversion, contrast, final */
const TOTAL_STEPS = 12;

/** Hero icon for narrative (non-quiz, non-card) steps — gives the NordVPN illustration feel. */
const HERO_ICON: Partial<Record<number, keyof typeof Ionicons.glyphMap>> = {
  0: "shield-checkmark",
  4: "alert-circle",
  5: "bulb",
  6: "shield-half",
  8: "person-circle",
  9: "lock-open",
  11: "checkmark-circle",
};

function buildGapSummary(answers: QuizAnswers): { headline: string; body: string } {
  const gaps: string[] = [];
  if (answers.monitorsAutomatically === false) gaps.push("always-on visibility");
  if (answers.hadSecurityIncident === true) gaps.push("incident readiness");
  if (answers.knowsRealtimePosture === false) gaps.push("moment-to-moment awareness");

  if (gaps.length === 0) {
    return {
      headline: "Strong baseline—still worth a second pair of eyes",
      body: "You answered like someone who pays attention. Even then, attacks spike when routines change. A steady monitor catches the one clever message that slips past habit.",
    };
  }
  const headline = "Here’s what that pattern usually means";
  if (gaps.length === 1) {
    return {
      headline,
      body: `From your answers, your day-to-day setup may be light on ${gaps[0]}—the place where “I’ll check later” costs people the most.`,
    };
  }
  if (gaps.length === 2) {
    return {
      headline,
      body: `From your answers, the weak spots cluster around ${gaps[0]} and ${gaps[1]}. That’s normal; it’s also exactly where guided protection helps first.`,
    };
  }
  return {
    headline,
    body: "From your answers, the usual weak spots line up: always-on visibility, moment-to-moment awareness, and incident readiness. None of that is shameful—it’s the modern default without tooling.",
  };
}

function estimateValueCopy(answers: QuizAnswers): string {
  const hadIncident = answers.hadSecurityIncident === true;
  const postureGap = answers.knowsRealtimePosture === false;
  if (hadIncident && postureGap) {
    return "Earlier signal on odd links and account behavior buys minutes—not hype, minutes—before a bad click or a rushed reply turns into real damage.";
  }
  if (hadIncident) {
    return "The next win isn’t paranoia; it’s speed. Catching the next impersonation or fake login page before you hand over a password or approve a transfer.";
  }
  if (postureGap) {
    return "When exposure is fuzzy, you guess under pressure. Clear context at decision time keeps “should I trust this?” from becoming a coin flip.";
  }
  return "Careful people still paste, tap, and forward in a hurry. Promonize: Your Defense Against Scams, Fraud, and Digital Threats.";
}

export default function OnboardingScreen(_props: Props) {
  const { colors } = useTheme();
  const { refreshOnboardingStatus } = useOnboardingGate();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswers>(INITIAL_ANSWERS);

  const isLast = index === TOTAL_STEPS - 1;
  const progress = useMemo(() => ((index + 1) / TOTAL_STEPS) * 100, [index]);
  const gapSummary = useMemo(() => buildGapSummary(answers), [answers]);
  const valueDetail = useMemo(() => estimateValueCopy(answers), [answers]);

  const finish = async () => {
    await completeOnboarding();
    void recordOnboardingCompleted();
    await refreshOnboardingStatus();
  };

  const goNext = useCallback(() => {
    setIndex((v) => Math.min(TOTAL_STEPS - 1, v + 1));
  }, []);

  const goBack = useCallback(() => {
    setIndex((v) => Math.max(0, v - 1));
  }, []);

  const onQuizAnswer = useCallback(
    (key: keyof QuizAnswers, value: boolean) => {
      setAnswers((prev) => ({ ...prev, [key]: value }));
      goNext();
    },
    [goNext],
  );

  const Hero = ({ name }: { name: keyof typeof Ionicons.glyphMap }) => (
    <View style={[styles.hero, { backgroundColor: colors.riskLowSurface }]}>
      <View style={[styles.heroInner, { backgroundColor: colors.cardBg }]}>
        <Ionicons name={name} size={52} color={colors.accentBlue} />
      </View>
    </View>
  );

  const heroIcon = HERO_ICON[index];

  const renderBody = () => {
    switch (index) {
      case 0:
        return (
          <>
            <Text style={[styles.eyebrow, { color: colors.accentBlue }]}>PROMONIZE</Text>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Scams don’t look fake anymore.</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              AI-generated phishing, fake support agents, and impersonation attacks are everywhere.
            </Text>
          </>
        );
      case 1:
        return (
          <>
            <Text style={[styles.stepLabel, { color: colors.accentBlue }]}>SELF-ASSESSMENT · 1 OF 3</Text>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>
              When something looks off, do you get automated help — or are you on your own?
            </Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              There’s no wrong answer. We only use this to tune how we talk about your risk—not to judge you.
            </Text>
            <View style={styles.choiceCol}>
              <SecondaryButton label="Yes" onPress={() => onQuizAnswer("monitorsAutomatically", true)} />
              <SecondaryButton label="No" onPress={() => onQuizAnswer("monitorsAutomatically", false)} />
            </View>
          </>
        );
      case 2:
        return (
          <>
            <Text style={[styles.stepLabel, { color: colors.accentBlue }]}>SELF-ASSESSMENT · 2 OF 3</Text>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>
              Have you had a real scare — phishing, fraud, or an account accessed without you expecting it?
            </Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>If yes, you already know how fast “I’m fine” turns into “what did I just do?”</Text>
            <View style={styles.choiceCol}>
              <SecondaryButton label="Yes" onPress={() => onQuizAnswer("hadSecurityIncident", true)} />
              <SecondaryButton label="No" onPress={() => onQuizAnswer("hadSecurityIncident", false)} />
            </View>
          </>
        );
      case 3:
        return (
          <>
            <Text style={[styles.stepLabel, { color: colors.accentBlue }]}>SELF-ASSESSMENT · 3 OF 3</Text>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>
              In the moment, could you honestly gauge your exposure — wrong link, fake request, copy-paste mistake?
            </Text>
            <View style={styles.choiceCol}>
              <SecondaryButton label="Yes" onPress={() => onQuizAnswer("knowsRealtimePosture", true)} />
              <SecondaryButton label="No" onPress={() => onQuizAnswer("knowsRealtimePosture", false)} />
            </View>
          </>
        );
      case 4:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>{gapSummary.headline}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{gapSummary.body}</Text>
          </>
        );
      case 5:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Most security apps protect devices. Not decisions.</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{valueDetail}</Text>
            <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
              Illustrative—not a promise of results. Real outcomes depend on what you run into and how you respond.
            </Text>
          </>
        );
      case 6:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Your defense against scams, fraud, and digital threats.</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              Promonize watches for manipulation, impersonation, and risky actions before you get tricked.
            </Text>
            <Text style={[styles.disclaimer, { color: colors.textMuted }]}>Coverage varies by permissions and device OS.</Text>
          </>
        );
      case 7:
        return (
          <>
            <Text style={[styles.eyebrow, { color: colors.accentBlue }]}>WHAT YOU’LL SEE FIRST</Text>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Exposure, expressed as one number</Text>
            <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>Your current exposure risk level</Text>
              <Text style={[styles.cardValue, { color: colors.textPrimary }]}>72% (High)</Text>
              <View style={[styles.bar, { backgroundColor: colors.border }]}>
                <View style={[styles.barFill, { width: "72%", backgroundColor: colors.riskHigh }]} />
              </View>
            </View>
            <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.accentBlue }]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>With Promonize</Text>
              <Text style={[styles.cardValue, { color: colors.accentBlue }]}>35% (Optimized)</Text>
              <View style={[styles.bar, { backgroundColor: colors.border }]}>
                <View style={[styles.barFill, { width: "35%", backgroundColor: colors.accentBlue }]} />
              </View>
            </View>
          </>
        );
      case 8:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Set up your profile to unlock personalized protection.</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              Sign in next so Promonize can tailor detection and coaching to your risk patterns.
            </Text>
          </>
        );
      case 9:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Unlock full protection</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              Turn on automatic monitoring, pre-action warnings, and faster detection across more scam surfaces.
            </Text>
          </>
        );
      case 10:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>Same inbox and browser — two very different outcomes</Text>
            <View style={styles.contrastCol}>
              <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.cardBg }]}>
                <Text style={[styles.contrastTitle, { color: colors.textSecondary }]}>WITHOUT PROMONIZE</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>You spot problems when you remember to look</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>Clever fakes slip through on a busy day</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>Urgency drives the click</Text>
              </View>
              <View style={[styles.card, { borderColor: colors.accentBlue, backgroundColor: colors.cardBg }]}>
                <Text style={[styles.contrastTitle, { color: colors.accentBlue }]}>WITH PROMONIZE</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>Risky content gets checked as it appears</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>You get a plain-language read before you act</Text>
                <Text style={[styles.bullet, { color: colors.textPrimary }]}>Decisions stay yours—just better informed</Text>
              </View>
            </View>
          </>
        );
      case 11:
        return (
          <>
            <Text style={[styles.headline, { color: colors.textPrimary }]}>You’re one step away from protection that feels calm and always ready.</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              After sign-in, enable Live Protection from Home to move from scan-only to automatic monitoring.
            </Text>
          </>
        );
      default:
        return null;
    }
  };

  const questionIndices = [1, 2, 3];
  const isQuestionStep = questionIndices.includes(index);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgSecondary }]} edges={["top", "left", "right", "bottom"]}>
      <View style={styles.topBar}>
        <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
          <View style={[styles.progressFill, { width: `${progress}%` as `${number}%`, backgroundColor: colors.accentBlue }]} />
        </View>
        <Pressable onPress={finish} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip introduction">
          <Text style={{ color: colors.textSecondary, fontWeight: "700" }}>Skip</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {heroIcon ? <Hero name={heroIcon} /> : null}
        {renderBody()}
      </ScrollView>

      <View style={styles.footer}>
        {isQuestionStep ? (
          index > 0 ? <LinkButton label="Back" onPress={goBack} /> : null
        ) : (
          <>
            <PrimaryButton
              label={isLast ? "Continue to sign in" : "Continue"}
              onPress={() => {
                if (isLast) {
                  void finish();
                  return;
                }
                goNext();
              }}
            />
            {index > 0 ? <LinkButton label="Back" onPress={goBack} /> : null}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
  },
  progressTrack: { flex: 1, height: 6, borderRadius: 999, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 24,
    gap: 14,
  },
  hero: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  heroInner: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.6, textAlign: "center" },
  stepLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textAlign: "center" },
  headline: { fontSize: 28, lineHeight: 36, fontWeight: "800", textAlign: "center" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "500", textAlign: "center" },
  disclaimer: { fontSize: 12, lineHeight: 18, fontWeight: "500", fontStyle: "italic", textAlign: "center" },
  choiceCol: { alignSelf: "stretch", gap: 12, marginTop: 12 },
  card: {
    alignSelf: "stretch",
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  cardLabel: { fontSize: 13, fontWeight: "600" },
  cardValue: { fontSize: 22, fontWeight: "800" },
  bar: { height: 8, borderRadius: 999, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  contrastCol: { alignSelf: "stretch", gap: 12, marginTop: 4 },
  contrastTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginBottom: 4 },
  bullet: { fontSize: 14, lineHeight: 21, fontWeight: "600" },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 4,
  },
});
