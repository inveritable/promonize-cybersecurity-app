import { Platform } from "react-native";

export type CapabilityState = "available" | "partial" | "unsupported" | "permission-required";

export type PlatformCapability = {
  id: string;
  title: string;
  description: string;
  state: CapabilityState;
  /** Optional copy that explains tradeoffs/limits for the user. */
  caveat?: string;
};

/**
 * Single source of truth for capability copy across the app.
 *
 * Goals:
 *  - Never overpromise system-wide interception on iOS (impossible on iOS).
 *  - Make explicit which Android features need permission vs. ship by default.
 *  - Keep wording aligned with what the implementation actually does after
 *    the Shield Reliability Upgrade (durable native queue, hybrid scoring).
 */
export function platformCapabilityMatrix(): PlatformCapability[] {
  if (Platform.OS === "android") {
    return [
      {
        id: "url-guard-cross-app",
        title: "Pre-action URL guard across all apps",
        description:
          "Warns before you open a risky link inside any app — uses on-device AI scoring with optional cloud second opinion.",
        state: "permission-required",
        caveat: "Requires Accessibility permission. You can revoke it any time in Android settings.",
      },
      {
        id: "notification-listener",
        title: "Scam-notification interception",
        description:
          "Reads incoming notification text and flags scam-like patterns. Decisions run on-device first, escalate when online.",
        state: "permission-required",
        caveat: "Requires Notification access permission.",
      },
      {
        id: "system-overlay",
        title: "Floating warning over other apps",
        description: "Shows the 'This looks like a scam. Are you sure?' prompt above any app.",
        state: "permission-required",
        caveat: "Requires Display over other apps.",
      },
      {
        id: "always-on",
        title: "Always-on protection (app closed)",
        description:
          "A long-running foreground service plus a durable on-disk queue keep detection and cloud sync working when Promonize isn't open.",
        state: "available",
        caveat: "Persistent low-priority notification is required by Android.",
      },
      {
        id: "sms-call-shield",
        title: "SMS + call shield",
        description:
          "Native receivers score suspicious SMS and high-risk callers on-device, then sync results when reachable.",
        state: "permission-required",
      },
      {
        id: "boot-restart",
        title: "Auto-restart after reboot",
        description:
          "After a phone restart, Promonize re-arms its services automatically — no need to open the app first.",
        state: "available",
      },
    ];
  }

  if (Platform.OS === "ios") {
    return [
      {
        id: "share-extension",
        title: "Share-to-Promonize",
        description: "Send any link or message to Promonize from the share sheet to be checked before you act.",
        state: "partial",
        caveat: "iOS does not let apps read what other apps show — sharing is the supported path.",
      },
      {
        id: "universal-links",
        title: "Universal-link guard",
        description: "Promonize-owned links open inside the app for a confirmation step.",
        state: "available",
      },
      {
        id: "clipboard-quick-check",
        title: "Tap to check clipboard",
        description:
          "When you copy a link, you can ask Promonize to score it instantly. We never read the clipboard silently.",
        state: "partial",
        caveat: "iOS shows a paste banner each time we read the clipboard, by design.",
      },
      {
        id: "keyboard-extension",
        title: "Sensitive-info keyboard extension",
        description:
          "Optional custom keyboard warns when typing passwords/seed phrases into untrusted fields.",
        state: "partial",
        caveat: "User must install Promonize keyboard and grant 'Allow Full Access'.",
      },
      {
        id: "notification-overlay",
        title: "Floating warning over other apps",
        description: "Not possible on iOS — the OS does not allow drawing over other apps.",
        state: "unsupported",
      },
      {
        id: "system-wide-url",
        title: "Pre-action URL guard across all apps",
        description:
          "iOS does not provide an API for third-party apps to intercept URL taps in other apps.",
        state: "unsupported",
        caveat:
          "We mitigate using share-to-Promonize, universal links, the Assistant, and tap-to-check clipboard.",
      },
    ];
  }

  return [];
}

export function platformIsAndroid() {
  return Platform.OS === "android";
}

export function platformIsIos() {
  return Platform.OS === "ios";
}

/**
 * Single short paragraph the UI can render so the user understands what
 * "system-wide" means on their platform without us promising the impossible.
 */
export function platformCoverageHeadline(): string {
  if (Platform.OS === "android") {
    return "Android: Pre-action protection across apps with your permission, plus always-on background scanning.";
  }
  if (Platform.OS === "ios") {
    return "iOS: Share-to-check, universal links, clipboard quick-check, and Assistant. iOS does not allow silent cross-app interception.";
  }
  return "";
}
