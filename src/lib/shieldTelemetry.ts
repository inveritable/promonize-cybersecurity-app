import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RiskAttribution, RiskSurface } from "./riskContract";

export type TelemetryEntry = {
  kind: string;
  riskScore: number;
  severity: string;
  decision: string | null;
  sourcePackage: string | null;
  timestamp: number;
  latencyMs?: number;
  /** Which detection path produced this verdict. */
  attribution?: RiskAttribution | string;
  /** Which surface (url-open, sms, notification, ...). */
  surface?: RiskSurface | string;
  /** Identifier of the producing model — lets us roll forward / detect regressions. */
  modelVersion?: string;
  /** 0..1 confidence reported by the producing pipeline. */
  confidence?: number;
};

export type AttributionCounts = Partial<Record<RiskAttribution, number>> & { unknown?: number };
export type SurfaceCounts = Record<string, number>;
export type LatencyHistogram = {
  buckets: { upToMs: number; count: number }[];
  p50?: number;
  p95?: number;
};

export type TelemetrySnapshot = {
  totalEvents: number;
  dangerousCount: number;
  suspiciousCount: number;
  safeCount: number;
  proceedCount: number;
  cancelCount: number;
  analyzeCount: number;
  topPackages: Array<{ pkg: string; count: number }>;
  averageLatencyMs: number | null;
  lastEventAt: number | null;
  attribution: AttributionCounts;
  /**
   * Share (0..1) of high-risk verdicts (severity=dangerous OR decision=block)
   * NOT attributed to `heuristic_only`. Targeted >= 0.7 by the rollout plan.
   */
  highRiskUpgradedRatio: number;
  surface: SurfaceCounts;
  modelVersions: Array<{ version: string; count: number }>;
  latencyByAttribution: Record<string, { count: number; averageMs: number }>;
  latencyHistogram: LatencyHistogram;
};

const TELEMETRY_KEY = "promonize_telemetry_v1";
const TELEMETRY_LIMIT = 250;
const LATENCY_BUCKETS_MS = [100, 250, 500, 1000, 2000, 5000];

export async function recordTelemetry(entry: TelemetryEntry) {
  try {
    const stored = await AsyncStorage.getItem(TELEMETRY_KEY);
    const list: TelemetryEntry[] = stored ? JSON.parse(stored) : [];
    list.unshift(entry);
    if (list.length > TELEMETRY_LIMIT) list.length = TELEMETRY_LIMIT;
    await AsyncStorage.setItem(TELEMETRY_KEY, JSON.stringify(list));
  } catch {
    /* non-fatal */
  }
}

export async function loadTelemetry(): Promise<TelemetryEntry[]> {
  try {
    const stored = await AsyncStorage.getItem(TELEMETRY_KEY);
    if (!stored) return [];
    return JSON.parse(stored) as TelemetryEntry[];
  } catch {
    return [];
  }
}

function emptySnapshot(): TelemetrySnapshot {
  return {
    totalEvents: 0,
    dangerousCount: 0,
    suspiciousCount: 0,
    safeCount: 0,
    proceedCount: 0,
    cancelCount: 0,
    analyzeCount: 0,
    topPackages: [],
    averageLatencyMs: null,
    lastEventAt: null,
    attribution: {},
    highRiskUpgradedRatio: 0,
    surface: {},
    modelVersions: [],
    latencyByAttribution: {},
    latencyHistogram: { buckets: LATENCY_BUCKETS_MS.map((upToMs) => ({ upToMs, count: 0 })) },
  };
}

export async function summarizeTelemetry(): Promise<TelemetrySnapshot> {
  const entries = await loadTelemetry();
  const snapshot = emptySnapshot();
  if (entries.length === 0) return snapshot;
  const pkgCounts = new Map<string, number>();
  const surfaceCounts = new Map<string, number>();
  const versionCounts = new Map<string, number>();
  const latencyByAttr = new Map<string, { total: number; count: number }>();
  const latencies: number[] = [];
  let highRiskTotal = 0;
  let highRiskUpgraded = 0;
  let latencyTotal = 0;
  let latencyCount = 0;
  const buckets = LATENCY_BUCKETS_MS.map((upToMs) => ({ upToMs, count: 0 }));

  for (const entry of entries) {
    if (entry.severity === "dangerous") snapshot.dangerousCount += 1;
    else if (entry.severity === "suspicious") snapshot.suspiciousCount += 1;
    else snapshot.safeCount += 1;
    if (entry.decision === "proceed") snapshot.proceedCount += 1;
    if (entry.decision === "cancel") snapshot.cancelCount += 1;
    if (entry.decision === "analyze") snapshot.analyzeCount += 1;

    const attribution = (entry.attribution as RiskAttribution | undefined) || "heuristic_only";
    snapshot.attribution[attribution] = (snapshot.attribution[attribution] || 0) + 1;

    if (entry.severity === "dangerous" || entry.decision === "block") {
      highRiskTotal += 1;
      if (attribution !== "heuristic_only") highRiskUpgraded += 1;
    }

    if (entry.surface) {
      const key = String(entry.surface);
      surfaceCounts.set(key, (surfaceCounts.get(key) || 0) + 1);
    }
    if (entry.modelVersion) {
      versionCounts.set(entry.modelVersion, (versionCounts.get(entry.modelVersion) || 0) + 1);
    }

    if (typeof entry.latencyMs === "number" && Number.isFinite(entry.latencyMs)) {
      latencyTotal += entry.latencyMs;
      latencyCount += 1;
      latencies.push(entry.latencyMs);
      const bucket = buckets.find((b) => entry.latencyMs! <= b.upToMs);
      if (bucket) bucket.count += 1;
      const slot = latencyByAttr.get(attribution) || { total: 0, count: 0 };
      slot.total += entry.latencyMs;
      slot.count += 1;
      latencyByAttr.set(attribution, slot);
    }
    if (entry.sourcePackage) {
      pkgCounts.set(entry.sourcePackage, (pkgCounts.get(entry.sourcePackage) || 0) + 1);
    }
  }

  snapshot.totalEvents = entries.length;
  snapshot.lastEventAt = entries[0]?.timestamp ?? null;
  snapshot.averageLatencyMs = latencyCount > 0 ? Math.round(latencyTotal / latencyCount) : null;
  snapshot.topPackages = [...pkgCounts.entries()]
    .map(([pkg, count]) => ({ pkg, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  snapshot.surface = Object.fromEntries(surfaceCounts.entries());
  snapshot.modelVersions = [...versionCounts.entries()]
    .map(([version, count]) => ({ version, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  snapshot.highRiskUpgradedRatio = highRiskTotal > 0 ? highRiskUpgraded / highRiskTotal : 0;
  snapshot.latencyByAttribution = Object.fromEntries(
    [...latencyByAttr.entries()].map(([attribution, { total, count }]) => [
      attribution,
      { count, averageMs: Math.round(total / count) },
    ]),
  );
  if (latencies.length > 0) {
    const sorted = [...latencies].sort((a, b) => a - b);
    snapshot.latencyHistogram = {
      buckets,
      p50: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.5))],
      p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
    };
  } else {
    snapshot.latencyHistogram = { buckets };
  }
  return snapshot;
}

export async function clearTelemetry() {
  await AsyncStorage.removeItem(TELEMETRY_KEY);
}
