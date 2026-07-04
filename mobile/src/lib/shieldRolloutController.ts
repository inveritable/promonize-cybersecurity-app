import {
  isInLocalModelRollout,
  loadRemoteFlags,
  refreshRemoteFlags,
  type RemoteFlags,
} from "./remoteFlags";
import {
  nativeGetRuntimeConfig,
  nativeResetFallbackFlag,
  nativeSetRuntimeConfig,
  type NativeRuntimeConfigSnapshot,
} from "./phoneShieldNative";
import { API_BASE_URL } from "./analysis";
import { supabase } from "./supabase";
import { setThresholdOffset } from "./phoneShield";
import { loadSettings, type ProtectionSettings } from "./settings";

/**
 * Centralized rollout decision for the hybrid local/cloud scoring stack.
 *
 * The rollout has three knobs that need to stay in sync between JS and native:
 *  1. `localModelEnabled`           — server feature flag, multiplied by
 *                                     `localModelRolloutPct` for staged rollout.
 *  2. `cloudEscalationEnabled`      — server feature flag.
 *  3. `forceHeuristicFallback`      — server kill switch OR native crash flag.
 *
 * We push the resolved snapshot to native via [nativeSetRuntimeConfig] so the
 * Kotlin services don't need to re-implement the same decision tree.
 */
export type RolloutDecision = {
  remote: RemoteFlags;
  settings: ProtectionSettings;
  /** Whether the local model is active for this client (post-rollout %). */
  localModelActive: boolean;
  /** Whether cloud escalation is permitted (server flag + JS settings). */
  cloudEscalationActive: boolean;
  /** True if the native side has fallen back to heuristics due to crashes. */
  nativeForcedFallback: boolean;
  /** Effective threshold offset applied to all surfaces. */
  effectiveThresholdOffset: number;
  /** Last native runtime config snapshot for diagnostics. */
  nativeSnapshot: NativeRuntimeConfigSnapshot | null;
};

export type RolloutOptions = {
  refresh?: boolean;
};

export async function evaluateRollout(options: RolloutOptions = {}): Promise<RolloutDecision> {
  const [settings, remote, nativeSnapshot] = await Promise.all([
    loadSettings(),
    options.refresh ? refreshRemoteFlags() : loadRemoteFlags(),
    nativeGetRuntimeConfig(),
  ]);

  const userOffset = settings.thresholdOffset || 0;
  const remoteOffset = remote.thresholdOffset || 0;
  const effectiveThresholdOffset = Math.max(-10, Math.min(10, userOffset + remoteOffset));
  setThresholdOffset(effectiveThresholdOffset);

  const inLocalModelBucket = await isInLocalModelRollout(remote);
  const nativeForcedFallback = nativeSnapshot.fallbackToHeuristic;
  // If the native side has crashed and forced fallback, we honor it until the
  // user (or a refreshed remote flag) explicitly re-enables the local model.
  const localModelActive = inLocalModelBucket && !nativeForcedFallback && !remote.forceHeuristicFallback;
  const cloudEscalationActive = remote.cloudEscalationEnabled;

  let authToken: string | null = null;
  try {
    authToken = supabase ? (await supabase.auth.getSession()).data.session?.access_token ?? null : null;
  } catch {
    authToken = null;
  }

  // Mirror to native so background services agree with us even after JS dies.
  nativeSetRuntimeConfig({
    apiBaseUrl: API_BASE_URL,
    authToken,
    thresholdOffset: effectiveThresholdOffset,
    localModelEnabled: localModelActive,
    cloudEscalationEnabled: cloudEscalationActive,
    modelVersionOverride: remote.modelVersionOverride,
  });

  return {
    remote,
    settings,
    localModelActive,
    cloudEscalationActive,
    nativeForcedFallback,
    effectiveThresholdOffset,
    nativeSnapshot,
  };
}

/**
 * Resets the native "fallback to heuristic" kill flag (set automatically on
 * native crashes inside the local model). Should be called when the user
 * explicitly opts back in or after a verified upgrade.
 */
export async function clearNativeFallback(): Promise<RolloutDecision> {
  nativeResetFallbackFlag();
  return evaluateRollout({ refresh: false });
}
