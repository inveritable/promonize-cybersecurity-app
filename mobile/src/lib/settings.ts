import AsyncStorage from "@react-native-async-storage/async-storage";

export type ProtectionSettings = {
  sensitivity: number;
  scanLinks: boolean;
  scamExplanations: boolean;
  proactiveAlerts: boolean;
  familyMode: boolean;
  /** Opt-in: suggest analyzing clipboard when you return to Home (no background monitoring). */
  personalizedInsights: boolean;
  /** User completed live protection setup — master switch for background monitoring UX. */
  liveProtectionEnabled: boolean;
  /** Live monitoring: SMS / messaging-style signals (native shield). */
  monitorMessages: boolean;
  /** Live monitoring: copied links / clipboard hints (pairs with monitorClipboard intent). */
  monitorClipboard: boolean;
  /** One-time consent from permission setup: scan copied links automatically without per-item prompt. */
  clipboardAutoScanAuthorized: boolean;
  /** OS-wide: AccessibilityService-driven URL/sensitive-info interception. */
  osWideUrlGuard: boolean;
  /** OS-wide: NotificationListener-driven scam-notification interception. */
  osWideNotificationGuard: boolean;
  /** Allow Promonize foreground service to keep watching when app is closed. */
  alwaysOnProtection: boolean;
  /** User-controlled risk threshold offset for warn/block. -10..+10 percentile shift. */
  thresholdOffset: number;
};

const SETTINGS_KEY = "promonize_settings";

export const defaultSettings: ProtectionSettings = {
  sensitivity: 70,
  scanLinks: true,
  scamExplanations: true,
  proactiveAlerts: true,
  familyMode: false,
  personalizedInsights: false,
  liveProtectionEnabled: false,
  monitorMessages: true,
  monitorClipboard: false,
  clipboardAutoScanAuthorized: false,
  osWideUrlGuard: false,
  osWideNotificationGuard: false,
  alwaysOnProtection: false,
  thresholdOffset: 0,
};

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function coerceNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export async function loadSettings(): Promise<ProtectionSettings> {
  try {
    const stored = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!stored) {
      return defaultSettings;
    }
    const parsed = JSON.parse(stored);
    return {
      sensitivity: coerceNumber(parsed?.sensitivity, defaultSettings.sensitivity),
      scanLinks: coerceBoolean(parsed?.scanLinks, defaultSettings.scanLinks),
      scamExplanations: coerceBoolean(parsed?.scamExplanations, defaultSettings.scamExplanations),
      proactiveAlerts: coerceBoolean(parsed?.proactiveAlerts, defaultSettings.proactiveAlerts),
      familyMode: coerceBoolean(parsed?.familyMode, defaultSettings.familyMode),
      personalizedInsights: coerceBoolean(parsed?.personalizedInsights, defaultSettings.personalizedInsights),
      liveProtectionEnabled: coerceBoolean(parsed?.liveProtectionEnabled, defaultSettings.liveProtectionEnabled),
      monitorMessages: coerceBoolean(parsed?.monitorMessages, defaultSettings.monitorMessages),
      monitorClipboard: coerceBoolean(parsed?.monitorClipboard, defaultSettings.monitorClipboard),
      clipboardAutoScanAuthorized: coerceBoolean(
        parsed?.clipboardAutoScanAuthorized,
        defaultSettings.clipboardAutoScanAuthorized,
      ),
      osWideUrlGuard: coerceBoolean(parsed?.osWideUrlGuard, defaultSettings.osWideUrlGuard),
      osWideNotificationGuard: coerceBoolean(
        parsed?.osWideNotificationGuard,
        defaultSettings.osWideNotificationGuard,
      ),
      alwaysOnProtection: coerceBoolean(parsed?.alwaysOnProtection, defaultSettings.alwaysOnProtection),
      thresholdOffset: Math.max(
        -10,
        Math.min(10, coerceNumber(parsed?.thresholdOffset, defaultSettings.thresholdOffset)),
      ),
    };
  } catch (error) {
    console.error("Failed to load settings:", error);
    return defaultSettings;
  }
}

export async function saveSettings(settings: ProtectionSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function updateSettings(
  patch: Partial<ProtectionSettings>,
): Promise<ProtectionSettings> {
  const current = await loadSettings();
  const next = { ...current, ...patch };
  await saveSettings(next);
  return next;
}
