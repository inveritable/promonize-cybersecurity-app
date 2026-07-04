function envBool(key, defaultValue) {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return defaultValue;
  return raw === "1" || raw.toLowerCase() === "true";
}

function envInt(key, defaultValue, min, max) {
  const parsed = Number.parseInt(String(process.env[key] ?? ""), 10);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.max(min, Math.min(max, parsed));
}

function envString(key) {
  const raw = process.env[key];
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

/**
 * Remote tuning flags for native Phone Shield clients. Values can be overridden
 * via environment variables on the backend host.
 */
export function getShieldFlags() {
  return {
    thresholdOffset: envInt("SHIELD_THRESHOLD_OFFSET", 0, -10, 10),
    urlGuardEnabled: envBool("SHIELD_URL_GUARD_ENABLED", true),
    notificationGuardEnabled: envBool("SHIELD_NOTIFICATION_GUARD_ENABLED", true),
    alwaysOnEnabled: envBool("SHIELD_ALWAYS_ON_ENABLED", true),
    localModelEnabled: envBool("SHIELD_LOCAL_MODEL_ENABLED", true),
    cloudEscalationEnabled: envBool("SHIELD_CLOUD_ESCALATION_ENABLED", true),
    modelVersionOverride: envString("SHIELD_MODEL_VERSION_OVERRIDE"),
    localModelRolloutPct: envInt("SHIELD_LOCAL_MODEL_ROLLOUT_PCT", 100, 0, 100),
    forceHeuristicFallback: envBool("SHIELD_FORCE_HEURISTIC_FALLBACK", false),
  };
}
