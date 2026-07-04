import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
} from "@expo-google-fonts/poppins";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthProvider } from "./src/context/AuthContext";
import { SubscriptionProvider } from "./src/context/SubscriptionContext";
import { ThemeProvider } from "./src/context/ThemeContext";
import { startInterceptionListeners } from "./src/lib/interceptionEvents";
import { flushShieldEvents } from "./src/lib/phoneShield";
import { startShareIntakeBridge } from "./src/lib/shareExtension";
import { startPhoneShieldLiveListeners } from "./src/lib/phoneShieldLive";
import {
  nativeDrainBufferedEvents,
  nativeFlushQueue,
  nativeGetProtectionState,
  nativeStartForegroundProtection,
} from "./src/lib/phoneShieldNative";
import { evaluateRollout } from "./src/lib/shieldRolloutController";
import { configureShieldNotificationPresentation } from "./src/lib/shieldAlerts";
import AppNavigator from "./src/navigation/AppNavigator";
import { lightColors } from "./src/theme/palette";

function AppBody() {
  useEffect(() => {
    configureShieldNotificationPresentation();
    const stopSms = startPhoneShieldLiveListeners();
    const stopInterception = startInterceptionListeners();
    const stopShareIntake = startShareIntakeBridge();
    return () => {
      stopSms();
      stopInterception();
      stopShareIntake();
    };
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [native, decision] = await Promise.all([
          nativeGetProtectionState(),
          evaluateRollout({ refresh: true }),
        ]);
        if (
          decision.settings.alwaysOnProtection &&
          decision.remote.alwaysOnEnabled &&
          !native.foregroundServiceRunning
        ) {
          nativeStartForegroundProtection();
        }
        nativeDrainBufferedEvents();
        nativeFlushQueue();
      } catch {
        /* non-fatal startup checks */
      }
    })();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void flushShieldEvents().catch(() => undefined);
        nativeDrainBufferedEvents();
        nativeFlushQueue();
        // Re-evaluate rollout on resume so a remote flag change applied while
        // the app was backgrounded propagates to native services.
        void evaluateRollout({ refresh: true }).catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <AppNavigator />
    </>
  );
}

/** Match default app chrome so hiding native splash does not flash a different shade. */
const bootBackground = lightColors.bgSecondary;

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: bootBackground }}>
      <AuthProvider>
        <SubscriptionProvider>
          <ThemeProvider>
            <AppBody />
          </ThemeProvider>
        </SubscriptionProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
