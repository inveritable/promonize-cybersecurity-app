import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Linking } from "react-native";
import { PrimaryButton, SecondaryButton } from "../components/Buttons";
import { Screen } from "../components/Screen";
import { Input } from "../components/ui";
import { logoSource } from "../brandingAssets";
import { useTheme } from "../context/ThemeContext";
import { fonts } from "../theme/typography";
import { createSessionFromUrl, signInWithGoogle } from "../lib/authOAuth";
import { checkSupabaseReachable, isSupabaseConfigured, supabase } from "../lib/supabase";

function mapAuthErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return "Authentication failed.";
  const message = error.message.toLowerCase();
  if (message.includes("email not confirmed")) return "Email not confirmed yet. Open your inbox and confirm first.";
  if (message.includes("invalid login credentials")) return "Invalid email or password.";
  if (message.includes("password should be at least")) return "Password is too short. Use at least 6 characters.";
  if (
    message.includes("network request failed") ||
    message.includes("failed to fetch") ||
    message.includes("failed to connect") ||
    message.includes("unable to resolve host") ||
    message.includes("could not connect")
  ) {
    return "Cannot reach Supabase. Confirm your project exists in the Supabase dashboard and that mobile/.env has the correct URL and anon key.";
  }
  return error.message;
}

export default function AuthScreen() {
  const { colors } = useTheme();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const emailRedirectTo = process.env.EXPO_PUBLIC_SUPABASE_REDIRECT_URL || "promonize://auth/callback";
  const authBusy = loading || googleLoading;

  useEffect(() => {
    let mounted = true;
    void checkSupabaseReachable().then((result) => {
      if (!mounted || result.ok) return;
      setConnectionMessage(result.message);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Handle OAuth return when the app is opened via promonize://auth/callback
  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return;
      void createSessionFromUrl(url).catch((error) => {
        setMessage(error instanceof Error ? error.message : "Sign-in callback failed.");
      });
    };

    void Linking.getInitialURL().then(handleUrl);
    const sub = Linking.addEventListener("url", ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  const submit = async () => {
    if (!supabase || !isSupabaseConfigured) {
      setMessage("Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }

    if (!email.trim() || !password.trim()) {
      setMessage("Email and password are required.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const reachability = await checkSupabaseReachable();
      if (!reachability.ok) {
        setMessage(reachability.message);
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { emailRedirectTo },
        });
        if (error) throw error;

        if (data.user && !data.session) {
          setMessage("Account created. Check your email to confirm, then sign in.");
        } else {
          setMessage("Account created and signed in.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
        setMessage("Signed in successfully.");
      }
    } catch (error) {
      setMessage(mapAuthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const onGoogleSignIn = async () => {
    if (!supabase || !isSupabaseConfigured) {
      setMessage("Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }

    setGoogleLoading(true);
    setMessage("");
    try {
      const reachability = await checkSupabaseReachable();
      if (!reachability.ok) {
        setMessage(reachability.message);
        return;
      }
      await signInWithGoogle();
    } catch (error) {
      setMessage(mapAuthErrorMessage(error));
    } finally {
      setGoogleLoading(false);
    }
  };

  const TabButton = ({ value, label }: { value: "signin" | "signup"; label: string }) => {
    const active = mode === value;
    return (
      <Pressable
        onPress={() => setMode(value)}
        style={[styles.tab, active && { backgroundColor: colors.cardBg, ...shadow }]}
      >
        <Text style={{ color: active ? colors.textPrimary : colors.textSecondary, fontFamily: fonts.semibold }}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <Screen scroll={false}>
      <View style={styles.container}>
        <View style={styles.brand}>
          <Image source={logoSource} style={styles.logo} resizeMode="contain" />
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {mode === "signin" ? "Welcome back" : "Create your account"}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Sign in or create an account to sync your protection profile securely.
          </Text>
        </View>

        <View style={[styles.segment, { backgroundColor: colors.bg, borderColor: colors.border }]}>
          <TabButton value="signin" label="Sign In" />
          <TabButton value="signup" label="Sign Up" />
        </View>

        <Input
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="Email address"
        />
        <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />

        <PrimaryButton
          label={mode === "signup" ? "Create account" : "Sign in"}
          onPress={() => void submit()}
          loading={loading}
          disabled={authBusy}
          style={{ marginTop: 4 }}
        />

        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          <Text style={[styles.dividerText, { color: colors.textMuted }]}>or</Text>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        </View>

        <SecondaryButton
          label="Continue with Google"
          onPress={() => void onGoogleSignIn()}
          loading={googleLoading}
          disabled={authBusy}
          leading={<Ionicons name="logo-google" size={20} color={colors.textPrimary} />}
        />

        {connectionMessage ? (
          <Text style={[styles.note, { color: colors.riskMedium }]}>{connectionMessage}</Text>
        ) : null}
        {message ? <Text style={[styles.note, { color: colors.textSecondary }]}>{message}</Text> : null}
      </View>
    </Screen>
  );
}

const shadow = {
  shadowColor: "rgba(15,23,42,0.18)",
  shadowOpacity: 1,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", gap: 16 },
  brand: { alignItems: "center", gap: 10, marginBottom: 4 },
  logo: { width: 64, height: 64 },
  title: { fontSize: 28, fontFamily: fonts.semibold, textAlign: "center", letterSpacing: -0.3 },
  subtitle: { fontSize: 15, lineHeight: 22, fontFamily: fonts.regular, textAlign: "center", paddingHorizontal: 8 },
  segment: { flexDirection: "row", borderRadius: 999, borderWidth: 1, padding: 4, gap: 4 },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: "center" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontFamily: fonts.medium, fontSize: 13 },
  note: { fontFamily: fonts.medium, textAlign: "center", lineHeight: 20 },
});
