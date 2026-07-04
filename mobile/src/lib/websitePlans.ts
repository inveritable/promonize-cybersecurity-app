import { Linking } from "react-native";

const DEFAULT_WEBSITE_PLANS_URL = "https://promonize.com/plans";

export function getWebsitePlansUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_WEBSITE_PLANS_URL?.trim();
  return fromEnv || DEFAULT_WEBSITE_PLANS_URL;
}

/** Opens the public website pricing/plans page in the system browser. */
export function openWebsitePlans(): void {
  const url = getWebsitePlansUrl();
  void Linking.openURL(url).catch(() => {
    /* optional: user cancelled or no handler */
  });
}
