import type { NavigatorScreenParams } from "@react-navigation/native";
import type { IncidentCategoryId } from "../lib/incidentRecovery";

export type MainTabParamList = {
  Home: undefined;
  Scanner: { initialScanType?: "text" | "link" } | undefined;
  Assistant: { prefillQuestion?: string } | undefined;
  History: undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  Onboarding: undefined;
  Auth: undefined;
  SubscriptionGate: undefined;
  Main: NavigatorScreenParams<MainTabParamList>;
  LiveProtectionOnboarding: undefined;
  IncidentProtection: { focus?: IncidentCategoryId } | undefined;
  DefenceControlPanel: undefined;
  Family: undefined;
  Privacy: undefined;
  Terms: undefined;
  Security: undefined;
  License: undefined;
};
