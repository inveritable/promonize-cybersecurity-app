/**
 * Unified risk contract — mirrors `mobile/src/lib/riskContract.ts` and
 * `RiskContract.kt` so native sync responses deserialize correctly.
 */

export const RISK_CONTRACT_VERSION = 1;

export const DEFAULT_SURFACE_THRESHOLDS = {
  "url-open": { warn: 35, block: 70 },
  notification: { warn: 35, block: 75 },
  send: { warn: 50, block: 80 },
  clipboard: { warn: 30, block: 65 },
  sms: { warn: 35, block: 70 },
  call: { warn: 35, block: 70 },
  share: { warn: 35, block: 70 },
};

export function severityFromScore(score) {
  if (score >= 70) return "dangerous";
  if (score >= 30) return "suspicious";
  return "safe";
}

export function decisionFor(surface, riskScore, thresholds = DEFAULT_SURFACE_THRESHOLDS) {
  const t = thresholds[surface] || DEFAULT_SURFACE_THRESHOLDS[surface] || { warn: 35, block: 70 };
  if (riskScore >= t.block) return "block";
  if (riskScore >= t.warn) return "warn";
  return "allow";
}

export function makeVerdict(input) {
  const score = Math.max(0, Math.min(100, Math.round(Number(input.riskScore) || 0)));
  const surface = input.surface || "url-open";
  const decision = input.decision || decisionFor(surface, score, input.thresholds);
  const severity = severityFromScore(score);
  const attribution = input.attribution || "heuristic_only";
  const confidence =
    typeof input.confidence === "number"
      ? Math.max(0, Math.min(1, input.confidence))
      : attribution === "cloud_escalated"
        ? 0.85
        : attribution === "local_model"
          ? 0.65
          : 0.4;

  return {
    contractVersion: RISK_CONTRACT_VERSION,
    surface,
    riskScore: score,
    severity,
    decision,
    confidence,
    attribution,
    modelVersion: input.modelVersion || "unknown",
    signals: Array.isArray(input.signals) ? input.signals : [],
    summary: input.summary || input.signals?.[0]?.reason || "",
    explanation: input.explanation,
    action: input.action,
    latencyMs: input.latencyMs,
    threshold: input.threshold,
    payload: input.payload && typeof input.payload === "object" ? input.payload : undefined,
    createdAt: typeof input.createdAt === "number" ? input.createdAt : Date.now(),
  };
}

export function parseRiskVerdict(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const surface = typeof r.surface === "string" ? r.surface : "url-open";
  const riskScore =
    typeof r.riskScore === "number" ? r.riskScore : Number(r.risk_score) || 0;
  const attribution = typeof r.attribution === "string" ? r.attribution : "heuristic_only";
  const modelVersion = typeof r.modelVersion === "string" ? r.modelVersion : "unknown";
  const signals = Array.isArray(r.signals)
    ? r.signals
        .filter((entry) => entry && typeof entry === "object" && typeof entry.reason === "string")
        .map((entry) => ({
          id: typeof entry.id === "string" ? entry.id : "signal",
          reason: entry.reason,
          ...(typeof entry.weight === "number" ? { weight: entry.weight } : {}),
        }))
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
    threshold: r.threshold && typeof r.threshold === "object" ? r.threshold : undefined,
    payload: r.payload && typeof r.payload === "object" ? r.payload : undefined,
    decision: typeof r.decision === "string" ? r.decision : undefined,
    createdAt: typeof r.createdAt === "number" ? r.createdAt : undefined,
  });
}

export function blendLocalAndCloud(local, cloud) {
  const cloudConfidence = typeof cloud.confidence === "number" ? cloud.confidence : 0.85;
  const cloudWeight = 0.5 + 0.5 * cloudConfidence;
  const localWeight = 1 - cloudWeight;
  const blendedScore = Math.round(cloud.riskScore * cloudWeight + local.riskScore * localWeight);
  const signals = [];
  if (Array.isArray(cloud.signals)) signals.push(...cloud.signals);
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
    createdAt: local.createdAt,
  });
}
