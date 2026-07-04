import { LinkingOptions, NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useCallback, useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { logoSource } from "../brandingAssets";
import { TabBarIcon } from "../components/TabBarIcon";
import { PremiumTabBarBackground, usePremiumTabBarMetrics } from "../components/PremiumTabBar";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { OnboardingGateProvider } from "../context/OnboardingGateContext";
import { useTheme } from "../context/ThemeContext";
import { hasCompletedOnboarding } from "../lib/onboarding";
import AuthScreen from "../screens/AuthScreen";
import AssistantScreen from "../screens/AssistantScreen";
import HistoryScreen from "../screens/HistoryScreen";
import DefenceControlPanelScreen from "../screens/DefenceControlPanelScreen";
import FamilyScreen from "../screens/FamilyScreen";
import HomeScreen from "../screens/HomeScreen";
import LicenseScreen from "../screens/LicenseScreen";
import IncidentProtectionScreen from "../screens/IncidentProtectionScreen";
import LiveProtectionOnboardingScreen from "../screens/LiveProtectionOnboardingScreen";
import OnboardingScreen from "../screens/OnboardingScreen";
import PrivacyScreen from "../screens/PrivacyScreen";
import TermsScreen from "../screens/TermsScreen";
import SecurityScreen from "../screens/SecurityScreen";
import SettingsScreen from "../screens/SettingsScreen";
import SubscriptionGateScreen from "../screens/SubscriptionGateScreen";
import { MainTabParamList, RootStackParamList } from "./types";
import { fonts, typeScale } from "../theme/typography";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
type TabName = Extract<keyof MainTabParamList, "Home" | "Assistant" | "History" | "Settings">;
const HEADER_LOGO_FRAME = 38;
const HEADER_LOGO_SIZE = 32;

/** Home tab header — Poppins semibold (CaBank design reference). */
function HomeBrandHeaderTitle() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View
        style={{
          width: HEADER_LOGO_FRAME,
          height: HEADER_LOGO_FRAME,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Image source={logoSource} style={{ width: HEADER_LOGO_SIZE, height: HEADER_LOGO_SIZE }} resizeMode="contain" />
      </View>
      <Text
        style={{
          fontFamily: fonts.semibold,
          fontSize: 20,
          letterSpacing: -0.2,
          color: colors.textPrimary,
        }}
      >
        Promonize
      </Text>
    </View>
  );
}

function MainTabs() {
  const { colors } = useTheme();
  const tabMetrics = usePremiumTabBarMetrics();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: {
          backgroundColor: colors.bgSecondary,
          shadowOpacity: 0,
          elevation: 0,
        },
        headerTitleStyle: { color: colors.textPrimary, fontFamily: fonts.semibold },
        headerTitle: () => <HomeBrandHeaderTitle />,
        headerTitleAlign: "left",
        headerShadowVisible: false,
        tabBarStyle: tabMetrics.tabBarStyle,
        tabBarBackground: () => <PremiumTabBarBackground />,
        sceneStyle: {
          backgroundColor: colors.bgSecondary,
          paddingBottom: tabMetrics.totalOccupied,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarLabelStyle: {
          ...typeScale.tab,
          marginTop: 0,
          marginBottom: 0,
        },
        tabBarActiveTintColor: colors.accentBlue,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarIcon: ({ focused, color }) => (
          <TabBarIcon name={route.name as TabName} focused={focused} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarLabel: "Home" }} />
      <Tab.Screen name="Assistant" component={AssistantScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const [doneOnboarding, setDoneOnboarding] = useState<boolean | null>(null);
  const { loading, isAuthenticated } = useAuth();
  const { loading: subscriptionLoading, hasAccess } = useSubscription();
  const { colors } = useTheme();

  const refreshOnboardingStatus = useCallback(async () => {
    setDoneOnboarding(await hasCompletedOnboarding());
  }, []);

  useEffect(() => {
    void refreshOnboardingStatus();
  }, [refreshOnboardingStatus]);

  /** No spinner — same bg as shell so boot feels like one surface until routes mount. */
  if (doneOnboarding === null || loading || (isAuthenticated && subscriptionLoading)) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  const stackKey =
    doneOnboarding === null
      ? "loading"
      : !doneOnboarding
        ? "onboarding"
        : isAuthenticated
          ? hasAccess
            ? "main"
            : "subscribe"
          : "auth";

  const linking: LinkingOptions<RootStackParamList> = {
    prefixes: ["promonize://"],
    config: {
      screens: {
        Auth: "auth/callback",
        Main: {
          screens: {
            Assistant: "review",
            Home: "home",
          },
        },
      },
    },
  };

  return (
    <OnboardingGateProvider refreshOnboardingStatus={refreshOnboardingStatus}>
      <NavigationContainer
        linking={linking}
        theme={{
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            background: colors.bg,
            card: colors.cardBg,
            text: colors.textPrimary,
            primary: colors.accentBlue,
            border: colors.border,
          },
        }}
      >
        <Stack.Navigator
          key={stackKey}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: "none",
          }}
        >
          {!doneOnboarding ? <Stack.Screen name="Onboarding" component={OnboardingScreen} /> : null}
          {doneOnboarding && !isAuthenticated ? <Stack.Screen name="Auth" component={AuthScreen} /> : null}
          {doneOnboarding && isAuthenticated && !hasAccess ? (
            <Stack.Screen name="SubscriptionGate" component={SubscriptionGateScreen} />
          ) : null}
          {doneOnboarding && isAuthenticated && hasAccess ? (
            <>
              <Stack.Screen name="Main" component={MainTabs} />
              <Stack.Screen
                name="LiveProtectionOnboarding"
                component={LiveProtectionOnboardingScreen}
                options={{
                  headerShown: true,
                  title: "Live protection",
                }}
              />
              <Stack.Screen
                name="IncidentProtection"
                component={IncidentProtectionScreen}
                options={{
                  headerShown: true,
                  title: "Incident Protection",
                }}
              />
              <Stack.Screen
                name="DefenceControlPanel"
                component={DefenceControlPanelScreen}
                options={{
                  headerShown: true,
                  title: "Defence Control Panel",
                }}
              />
              <Stack.Screen
                name="Family"
                component={FamilyScreen}
                options={{
                  headerShown: true,
                  title: "Family plan",
                }}
              />
            </>
          ) : null}
          <Stack.Screen name="Privacy" component={PrivacyScreen} />
          <Stack.Screen name="Terms" component={TermsScreen} />
          <Stack.Screen name="Security" component={SecurityScreen} />
          <Stack.Screen name="License" component={LicenseScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </OnboardingGateProvider>
  );
}
