/**
 * Unified risk contract shared by native services, JS, and backend.
 *
 * Every detection — whether produced by Android Kotlin services,
 * the React Native JS layer, or the cloud deep analyzer — must serialize
 * into this shape so we can: attribute model paths, gate rollouts,
 * compute meaningful telemetry, and reason about confidence.
 */

export const RISK_CONTRACT_VERSION = 1;

export type RiskSurface =
  | "url-open"
  | "notification"
  | "send"
  | "clipboard"
  | "sms"
  | "call"
  | "share";

export type RiskAttribution =
  | "heuristic_only"
  | "local_model"
  | "cloud_escalated"
  | "offline_fallback"
  | "cache";

export type RiskDecision = "allow" | "warn" | "block";

export type RiskSeverity = "safe" | "suspicious" | "dangerous";

export type RiskSignal = {
  /** Stable id for analytics/grouping (e.g. "url.shortener", "text.urgency"). */
  id: string;
  /** Human-readable reason shown to users. */
  reason: string;
  /** Optional 0..1 weight contribution; informational only. */
  weight?: number;
};

/**
 * The canonical verdict object.
 *
 * `riskScore` is 0..100 (higher = riskier).
 * `confidence` is 0..1 — how sure the producing pipeline is about its score.
 * `attribution` records WHICH path produced the verdict so we can measure
 * "are users still on heuristic_only or have we moved them to local_model?".
 */
export type RiskVerdict = {
  contractVersion: typeof RISK_CONTRACT_VERSION;
  surface: RiskSurface;
  riskScore: number;
  severity: RiskSeverity;
  decision: RiskDecision;
  confidence: number;
  attribution: RiskAttribution;
  modelVersion: string;
  signals: RiskSignal[];
  /** Short user-facing summary line. */
  summary: string;
  /** Optional longer explanation. */
  explanation?: string;
  /** Optional short call-to-action. */
  action?: string;
  /** ms latency from detection start to verdict. */
  latencyMs?: number;
  /** Effective thresholds at decision time. */
  threshold?: { warn: number; block: number };
  /** Optional map of raw payload bits (url, sender, package, etc.). */
  payload?: Record<string, unknown>;
  /** Wall-clock ms timestamp the verdict was produced. */
  createdAt: number;
};

export type ThresholdPair = { warn: number; block: number };

export const DEFAULT_SURFACE_THRESHOLDS: Record<RiskSurface, ThresholdPair> = {
  "url-open": { warn: 35, block: 70 },
  notification: { warn: 35, block: 75 },
  send: { warn: 50, block: 80 },
  clipboard: { warn: 30, block: 65 },
  sms: { warn: 35, block: 70 },
  call: { warn: 35, block: 70 },
  share: { warn: 35, block: 70 },
};

export function severityFromScore(score: number): RiskSeverity {
  if (score >= 70) return "dangerous";
  if (score >= 30) return "suspicious";
  return "safe";
}

export function decisionFor(
  surface: RiskSurface,
  riskScore: number,
  thresholds: Record<RiskSurface, ThresholdPair> = DEFAULT_SURFACE_THRESHOLDS,
): RiskDecision {
  const t = thresholds[surface] || DEFAULT_SURFACE_THRESHOLDS[surface];
  if (riskScore >= t.block) return "block";
  if (riskScore >= t.warn) return "warn";
  return "allow";
}

export function makeVerdict(input: {
  surface: RiskSurface;
  riskScore: number;
  attribution: RiskAttribution;
  modelVersion: string;
  signals?: RiskSignal[];
  summary?: string;
  explanation?: string;
  action?: string;
  confidence?: number;
  latencyMs?: number;
  threshold?: ThresholdPair;
  payload?: Record<string, unknown>;
  decision?: RiskDecision;
}): RiskVerdict {
  const score = Math.max(0, Math.min(100, Math.round(input.riskScore)));
  const decision = input.decision ?? decisionFor(input.surface, score);
  const severity = severityFromScore(score);
  const confidence =
    typeof input.confidence === "number"
      ? Math.max(0, Math.min(1, input.confidence))
      : input.attribution === "cloud_escalated"
        ? 0.85
        : input.attribution === "local_model"
          ? 0.65
          : 0.4;
  return {
    contractVersion: RISK_CONTRACT_VERSION,
    surface: input.surface,
    riskScore: score,
    severity,
    decision,
    confidence,
    attribution: input.attribution,
    modelVersion: input.modelVersion || "unknown",
    signals: input.signals || [],
    summary: input.summary || (input.signals && input.signals[0]?.reason) || "",
    explanation: input.explanation,
    action: input.action,
    latencyMs: input.latencyMs,
    threshold: input.threshold,
    payload: input.payload,
    createdAt: Date.now(),
  };
}

/**
 * Blend a local score with a cloud score, weighting cloud higher when its
 * confidence is high. Returns a verdict attributed to `cloud_escalated`.
 */
export function blendLocalAndCloud(
  local: RiskVerdict,
  cloud: { riskScore: number; signals?: RiskSignal[]; modelVersion?: string; confidence?: number; explanation?: string },
): RiskVerdict {
  const cloudConfidence = typeof cloud.confidence === "number" ? cloud.confidence : 0.85;
  const cloudWeight = 0.5 + 0.5 * cloudConfidence;
  const localWeight = 1 - cloudWeight;
  const blendedScore = Math.round(cloud.riskScore * cloudWeight + local.riskScore * localWeight);
  const signals: RiskSignal[] = [];
  if (cloud.signals?.length) signals.push(...cloud.signals);
  for (const s of local.signals || []) {
    if (!signals.find((x) => x.id === s.id)) signals.push(s);
  }
  return makeVerdict({
    surface: local.surface,
    riskScore: blendedScore,
    attribution: "cloud_escalated",
    modelVersion: cloud.modelVersion || local.modelVersion,
    signals,
    summary: signals[0]?.reason || local.summary,
    explanation: cloud.explanation || local.explanation,
    action: blendedScore >= 70 ? local.action || "Do not proceed." : local.action,
    confidence: Math.max(local.confidence, cloudConfidence),
    threshold: local.threshold,
    payload: local.payload,
  });
}

/**
 * Parse a partial native/JS object into a strict verdict; missing fields
 * fall back to safe defaults rather than crashing the caller.
 */
export function parseRiskVerdict(raw: unknown): RiskVerdict | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<RiskVerdict> & Record<string, unknown>;
  const surface = (typeof r.surface === "string" ? r.surface : "url-open") as RiskSurface;
  const riskScore =
    typeof r.riskScore === "number" ? r.riskScore : Number((r as { risk_score?: number }).risk_score) || 0;
  const attribution =
    (typeof r.attribution === "string" ? r.attribution : "heuristic_only") as RiskAttribution;
  const modelVersion = typeof r.modelVersion === "string" ? r.modelVersion : "unknown";
  const signals: RiskSignal[] = Array.isArray(r.signals)
    ? (r.signals as unknown[]).reduce<RiskSignal[]>((acc, entry) => {
        if (!entry || typeof entry !== "object") return acc;
        const e = entry as Partial<RiskSignal>;
        if (typeof e.reason !== "string") return acc;
        const next: RiskSignal = {
          id: typeof e.id === "string" ? e.id : "signal",
          reason: e.reason,
        };
        if (typeof e.weight === "number") next.weight = e.weight;
        acc.push(next);
        return acc;
      }, [])
    : [];
  return makeVerdict({
    surface,
    riskScore,
    attribution,
    modelVersion,
    signals,
    summary: typeof r.summary === "string" ? r.summary : undefined,
    explanation: typeof r.explanation === "string" ? r.explanation : undefined,
    action: typeof r.action === "string" ? r.action : undefined,
    confidence: typeof r.confidence === "number" ? r.confidence : undefined,
    latencyMs: typeof r.latencyMs === "number" ? r.latencyMs : undefined,
    threshold: r.threshold && typeof r.threshold === "object" ? (r.threshold as ThresholdPair) : undefined,
    payload: r.payload && typeof r.payload === "object" ? (r.payload as Record<string, unknown>) : undefined,
    decision: typeof r.decision === "string" ? (r.decision as RiskDecision) : undefined,
  });
}
