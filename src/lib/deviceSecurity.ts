import { Platform } from "react-native";
import { getShieldPermissions, shieldFlags } from "./phoneShield";

export type SecurityFinding = {
  id: string;
  title: string;
  severity: "low" | "medium" | "high";
  status: "ok" | "warn" | "action_required";
  recommendation: string;
};

export type DeviceSecurityReport = {
  score: number;
  generatedAt: string;
  findings: SecurityFinding[];
};

export async function runDeviceSecurityScan(): Promise<DeviceSecurityReport> {
  const permissions = await getShieldPermissions();
  const findings: SecurityFinding[] = [];

  if (Platform.OS !== "android") {
    findings.push({
      id: "platform_support",
      title: "Android security scanners unavailable",
      severity: "medium",
      status: "warn",
      recommendation: "Use Android build for full phone shield capabilities.",
    });
  }

  findings.push({
    id: "shield_master",
    title: "Phone Shield feature flags",
    severity: shieldFlags.enabled ? "low" : "high",
    status: shieldFlags.enabled ? "ok" : "action_required",
    recommendation: shieldFlags.enabled
      ? "Real-time protections are enabled."
      : "Enable EXPO_PUBLIC_PHONE_SHIELD_ENABLED to activate protections.",
  });

  findings.push({
    id: "sms_permission",
    title: "SMS monitoring permission",
    severity: permissions.sms ? "low" : "high",
    status: permissions.sms ? "ok" : "action_required",
    recommendation: permissions.sms
      ? "SMS scanner can inspect suspicious messages."
      : "Grant SMS permission to detect scams in incoming messages.",
  });

  findings.push({
    id: "call_permission",
    title: "Call risk permission",
    severity: permissions.calls ? "low" : "medium",
    status: permissions.calls ? "ok" : "warn",
    recommendation: permissions.calls
      ? "Call risk shield can screen known scam numbers."
      : "Grant call permissions for incoming call risk checks.",
  });

  findings.push({
    id: "notifications_permission",
    title: "Alert notification permission",
    severity: permissions.notifications ? "low" : "medium",
    status: permissions.notifications ? "ok" : "warn",
    recommendation: permissions.notifications
      ? "Instant shield alerts are enabled."
      : "Enable notifications so risky events can trigger immediate alerts.",
  });

  let score = 100;
  for (const finding of findings) {
    if (finding.status === "action_required") score -= 25;
    else if (finding.status === "warn") score -= 10;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    generatedAt: new Date().toISOString(),
    findings,
  };
}
