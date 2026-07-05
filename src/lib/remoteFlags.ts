import { API_BASE_URL } from "./analysis";
import { apiAuthHeaders } from "./apiAuth";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type RemoteFlags = {
  thresholdOffset: number;
  urlGuardEnabled: boolean;
  notificationGuardEnabled: boolean;
  alwaysOnEnabled: boolean;
  /** When true, native services may run [LocalRiskModel] before falling back to heuristics. */
  localModelEnabled: boolean;
  /** When true, the native sync worker may escalate verdicts to the cloud deep analyzer. */
  cloudEscalationEnabled: boolean;
  /** Optional model version override (lets the server steer rollouts). */
  modelVersionOverride: string | null;
  /** 0..100: percentage of clients that should run the new local model rollout. */
  localModelRolloutPct: number;
  /** Server-mandated kill-switch: forces native services to fall back to heuristics regardless of local state. */
  forceHeuristicFallback: boolean;
  fetchedAt: number;
};

const FLAG_KEY = "promonize_remote_flags_v1";
const CLIENT_ID_KEY = "promonize_client_id_v1";
const FETCH_TIMEOUT_MS = 1500;

const DEFAULT_FLAGS: RemoteFlags = {
  thresholdOffset: 0,
  urlGuardEnabled: true,
  notificationGuardEnabled: true,
  alwaysOnEnabled: true,
  localModelEnabled: true,
  cloudEscalationEnabled: true,
  modelVersionOverride: null,
  localModelRolloutPct: 100,
  forceHeuristicFallback: false,
  fetchedAt: 0,
};

let cachedClientId: string | null = null;

async function getOrCreateClientId(): Promise<string> {
  if (cachedClientId) return cachedClientId;
  try {
    const existing = await AsyncStorage.getItem(CLIENT_ID_KEY);
    if (existing) {
      cachedClientId = existing;
      return existing;
    }
    const fresh =
      "c-" +
      Math.random().toString(36).slice(2, 10) +
      Math.random().toString(36).slice(2, 10);
    await AsyncStorage.setItem(CLIENT_ID_KEY, fresh);
    cachedClientId = fresh;
    return fresh;
  } catch {
    return "c-anon";
  }
}

/**
 * Stable bucket 0..99 derived from the client id so a `localModelRolloutPct`
 * value gives consistent enrollment across launches.
 */
export async function getRolloutBucket(): Promise<number> {
  const id = await getOrCreateClientId();
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % 100;
}

export async function isInLocalModelRollout(flags: RemoteFlags): Promise<boolean> {
  if (!flags.localModelEnabled) return false;
  if (flags.forceHeuristicFallback) return false;
  if (flags.localModelRolloutPct >= 100) return true;
  if (flags.localModelRolloutPct <= 0) return false;
  const bucket = await getRolloutBucket();
  return bucket < flags.localModelRolloutPct;
}

export async function loadRemoteFlags(): Promise<RemoteFlags> {
  try {
    const raw = await AsyncStorage.getItem(FLAG_KEY);
    if (!raw) return DEFAULT_FLAGS;
    const parsed = JSON.parse(raw) as Partial<RemoteFlags>;
    return {
      ...DEFAULT_FLAGS,
      ...parsed,
      fetchedAt: typeof parsed.fetchedAt === "number" ? parsed.fetchedAt : 0,
    };
  } catch {
    return DEFAULT_FLAGS;
  }
}

/**
 * Periodically refresh remote tuning. Server endpoint is best-effort and
 * optional — local thresholds keep working if it does not exist.
 */
export async function refreshRemoteFlags(): Promise<RemoteFlags> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const clientId = await getOrCreateClientId();
    const response = await fetch(`${API_BASE_URL}/shield/flags?clientId=${encodeURIComponent(clientId)}`, {
      signal: controller.signal,
      headers: await apiAuthHeaders(),
    });
    if (!response.ok) throw new Error("flags_unavailable");
    const payload = (await response.json()) as Partial<RemoteFlags>;
    const merged: RemoteFlags = {
      thresholdOffset:
        typeof payload.thresholdOffset === "number"
          ? Math.max(-10, Math.min(10, payload.thresholdOffset))
          : DEFAULT_FLAGS.thresholdOffset,
      urlGuardEnabled:
        typeof payload.urlGuardEnabled === "boolean" ? payload.urlGuardEnabled : DEFAULT_FLAGS.urlGuardEnabled,
      notificationGuardEnabled:
        typeof payload.notificationGuardEnabled === "boolean"
          ? payload.notificationGuardEnabled
          : DEFAULT_FLAGS.notificationGuardEnabled,
      alwaysOnEnabled:
        typeof payload.alwaysOnEnabled === "boolean" ? payload.alwaysOnEnabled : DEFAULT_FLAGS.alwaysOnEnabled,
      localModelEnabled:
        typeof payload.localModelEnabled === "boolean"
          ? payload.localModelEnabled
          : DEFAULT_FLAGS.localModelEnabled,
      cloudEscalationEnabled:
        typeof payload.cloudEscalationEnabled === "boolean"
          ? payload.cloudEscalationEnabled
          : DEFAULT_FLAGS.cloudEscalationEnabled,
      modelVersionOverride:
        typeof payload.modelVersionOverride === "string" && payload.modelVersionOverride.length > 0
          ? payload.modelVersionOverride
          : DEFAULT_FLAGS.modelVersionOverride,
      localModelRolloutPct:
        typeof payload.localModelRolloutPct === "number"
          ? Math.max(0, Math.min(100, Math.round(payload.localModelRolloutPct)))
          : DEFAULT_FLAGS.localModelRolloutPct,
      forceHeuristicFallback:
        typeof payload.forceHeuristicFallback === "boolean"
          ? payload.forceHeuristicFallback
          : DEFAULT_FLAGS.forceHeuristicFallback,
      fetchedAt: Date.now(),
    };
    await AsyncStorage.setItem(FLAG_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return loadRemoteFlags();
  } finally {
    clearTimeout(timeoutId);
  }
}
