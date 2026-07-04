import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const CHANNEL_ID = "promonize_shield_sms";
const CALL_CHANNEL_ID = "promonize_shield_call";
const WARN_THRESHOLD = 35;
const BLOCK_THRESHOLD = 70;

/** Expo Go on Android dropped the notifications native module (SDK 53+); use a dev build for real alerts. */
function shieldNotificationsSupported(): boolean {
  if (Platform.OS === "web") return false;
  if (Platform.OS === "android" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return false;
  }
  return true;
}

let smsChannelEnsured = false;
let callChannelEnsured = false;

async function ensureAndroidChannel() {
  if (Platform.OS !== "android" || smsChannelEnsured) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Shield · SMS",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 220, 120, 220],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  smsChannelEnsured = true;
}

async function ensureCallChannel() {
  if (Platform.OS !== "android" || callChannelEnsured) return;
  await Notifications.setNotificationChannelAsync(CALL_CHANNEL_ID, {
    name: "Shield · Calls",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 220, 120, 220],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  callChannelEnsured = true;
}

/** Call once at startup so foreground shield alerts behave consistently. */
export function configureShieldNotificationPresentation() {
  if (!shieldNotificationsSupported()) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    /* Expo Go / partial native module */
  }
}

/**
 * After an on-device SMS scan (JS running), surface high-risk results as a local notification.
 * Native heuristics may also notify — this path is **AI score ≥ 70** only to reduce noise.
 */
export async function maybePresentSmsHighRiskNotification(opts: {
  riskScore: number;
  address: string;
  preview: string;
}): Promise<void> {
  if (Platform.OS !== "android" || !shieldNotificationsSupported()) return;
  const { riskScore, address, preview } = opts;
  if (riskScore < 70) return;

  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      if (req.status !== "granted") return;
    }

    await ensureAndroidChannel();

    const from = address?.trim() ? address.trim() : "Unknown sender";
    const snippet = preview.trim().slice(0, 140) + (preview.trim().length > 140 ? "…" : "");

    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Promonize · High-risk SMS",
        body: `Model flagged high risk from ${from}. ${snippet ? `${snippet} ` : ""}Open the app to review before you act.`,
        sound: "default",
        data: { kind: "shield_sms_high", riskScore },
      },
      trigger: { channelId: CHANNEL_ID },
    });
  } catch {
    /* Unavailable in Expo Go or when native scheduler is missing */
  }
}

/** JS-layer alert when an incoming call is scored high-risk while the app is open. */
export async function maybePresentCallHighRiskNotification(opts: {
  riskScore: number;
  phoneNumber: string;
  summary: string;
  blocked?: boolean;
  warned?: boolean;
}): Promise<void> {
  if (Platform.OS !== "android" || !shieldNotificationsSupported()) return;
  const { riskScore, phoneNumber, summary, blocked, warned } = opts;
  if (riskScore < WARN_THRESHOLD && !blocked && !warned) return;

  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      if (req.status !== "granted") return;
    }

    await ensureAndroidChannel();
    await ensureCallChannel();

    const from = phoneNumber?.trim() ? phoneNumber.trim() : "Unknown caller";
    const title = blocked || riskScore >= BLOCK_THRESHOLD
      ? "Promonize · High-risk call blocked"
      : "Promonize · Suspicious caller";
    const body =
      blocked || riskScore >= BLOCK_THRESHOLD
        ? `${from} was flagged (${riskScore}/100). ${summary.slice(0, 120)}`
        : `${from} looks suspicious (${riskScore}/100). ${summary.slice(0, 120)}`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: "default",
        data: { kind: "shield_call_high", riskScore, blocked: Boolean(blocked) },
      },
      trigger: { channelId: CALL_CHANNEL_ID },
    });
  } catch {
    /* Unavailable in Expo Go or when native scheduler is missing */
  }
}

