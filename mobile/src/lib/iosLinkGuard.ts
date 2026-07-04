import * as Clipboard from "expo-clipboard";
import { Linking, Platform } from "react-native";
import { precheckUrlVerdict } from "./phoneShield";
import type { RiskVerdict } from "./riskContract";

/**
 * iOS does not allow third-party apps to intercept system-wide URL opens or
 * keyboard input across other apps. The closest "best possible" surfaces are:
 *
 *  1. Share extension — the user must explicitly Share to Promonize.
 *  2. Universal links — Promonize-owned domains open inside the app.
 *  3. Clipboard quick-check — when the app foregrounds, we can opportunistically
 *     check the most recently copied link and offer protection in one tap.
 *  4. Manual paste-to-check from the Assistant tab.
 *
 * This module gives a tiny, well-documented helper for (3) and (4). It never
 * reads the clipboard without an explicit user action — iOS surfaces a paste
 * banner now, and we want to play by the rules.
 */

export type ClipboardLinkSnapshot = {
  url: string;
  verdict: RiskVerdict;
};

const URL_REGEX = /\bhttps?:\/\/[^\s<>"']+/i;

/**
 * If the user explicitly asks to "check what I copied", read the clipboard
 * once, find the first URL, and return its precheck verdict. Returns null if
 * the clipboard does not contain a URL.
 */
export async function checkClipboardForRiskyLink(): Promise<ClipboardLinkSnapshot | null> {
  try {
    const hasContent = await Clipboard.hasStringAsync();
    if (!hasContent) return null;
    const text = await Clipboard.getStringAsync();
    const match = text.match(URL_REGEX);
    if (!match) return null;
    const url = match[0];
    const verdict = await precheckUrlVerdict(url);
    return { url, verdict };
  } catch {
    return null;
  }
}

/**
 * Deep-link / share-extension intake helper. Both platforms benefit from this
 * — on iOS it's the primary user path, on Android it's a fallback.
 */
export async function checkAndOptionallyOpen(url: string, options?: { openIfSafe?: boolean }): Promise<{ verdict: RiskVerdict; opened: boolean }> {
  const verdict = await precheckUrlVerdict(url);
  const openIfSafe = options?.openIfSafe ?? false;
  if (openIfSafe && verdict.decision !== "block") {
    try {
      await Linking.openURL(url);
      return { verdict, opened: true };
    } catch {
      return { verdict, opened: false };
    }
  }
  return { verdict, opened: false };
}

/**
 * Surfaces a single explanatory string the UI can render. We keep iOS-specific
 * wording here so screens stay simple.
 */
export function describeIosCoverage(): string {
  if (Platform.OS !== "ios") {
    return "Promonize protects across apps natively on Android.";
  }
  return [
    "iOS does not let any app silently watch other apps.",
    "Promonize covers iOS in three ways: Share to Promonize from any link,",
    "tap to check the clipboard when you copy something risky,",
    "and ask the Assistant before you act on something suspicious.",
  ].join(" ");
}
