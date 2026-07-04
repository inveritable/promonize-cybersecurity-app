import type { ShieldPermissionState, ShieldStatus } from "./phoneShield";
import type { ProtectionSettings } from "./settings";
import type { ThemeColors } from "../theme/palette";

export type SafetyScoreInput = {
  liveProtectionEnabled: boolean;
  permissions: ShieldPermissionState | null;
  /** Medium/high-risk scans in recent history — small penalty only. */
  suspiciousScanCount?: number;
  /** Optional threat telemetry; does not dominate the score when setup is complete. */
  shieldStatus?: ShieldStatus | null;
  settings?: ProtectionSettings | null;
};

/**
 * Home "Score" reflects how fully protection is configured on this device,
 * not global backend threat counts (which are unrelated to granting permissions).
 */
export function computeSafetyScore(input: SafetyScoreInput): number {
  const suspicious = Math.max(0, input.suspiciousScanCount ?? 0);

  if (!input.liveProtectionEnabled) {
    // Standby: encourage turning live protection on; cap well below "fully protected".
    return Math.max(0, Math.min(70, 70 - Math.min(12, suspicious * 4)));
  }

  let score = 100;
  const perms = input.permissions;

  if (perms) {
    if (!perms.sms) score -= 18;
    if (!perms.calls) score -= 10;
    if (!perms.notifications) score -= 8;
    // Always-on / cross-app guards (Android native module).
    if (perms.accessibility === false) score -= 12;
    if (perms.notificationListener === false) score -= 10;
    if (perms.overlay === false) score -= 6;
  } else {
    // Permissions still loading after onboarding — don't flash 100 prematurely.
    score -= 6;
  }

  const settings = input.settings;
  if (settings) {
    if (!settings.monitorMessages) score -= 6;
    if (settings.monitorClipboard && !settings.clipboardAutoScanAuthorized) score -= 4;
  }

  // Recent suspicious scans: minor drag, not a cliff.
  score -= Math.min(15, suspicious * 5);

  // Residual threat activity (user-scoped when API sends auth): small nudge only.
  const shield = input.shieldStatus;
  if (shield?.status === "warning") {
    score -= Math.min(8, (shield.suspiciousCount ?? 0) * 2);
  } else if (shield?.status === "degraded") {
    score -= Math.min(12, 8 + (shield.dangerousCount ?? 0) * 2);
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function isStrongSafetyScore(score: number): boolean {
  return score > 70;
}

/** Hero wash follows the numeric score — not legacy shield status alone. */
export function heroGradientForScore(score: number, colors: ThemeColors): [string, string] {
  if (score > 70) {
    return [`${colors.riskLow}45`, `${colors.riskLow}18`];
  }
  if (score > 55) {
    return [`${colors.riskMedium}24`, colors.bgSecondary];
  }
  return [`${colors.riskHigh}28`, colors.bgSecondary];
}

export function heroAccentForScore(score: number, colors: ThemeColors): string {
  if (score > 70) return colors.riskLow;
  if (score > 55) return colors.riskMedium;
  return colors.riskHigh;
}
