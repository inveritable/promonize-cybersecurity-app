export function riskLabelFromScore(score) {
  if (score >= 70) return "dangerous";
  if (score >= 30) return "suspicious";
  return "safe";
}

export function verdictFromLabel(label) {
  if (label === "dangerous") return "Likely scam";
  if (label === "suspicious") return "Suspicious";
  return "Safe";
}

export function buildScanResponse({
  scanId,
  scanType,
  score,
  reasons,
  explanation,
  recommendedAction,
  indicators,
  confidence,
  signals,
  model,
  latencyMs,
  tactics,
}) {
  const riskScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const riskLabel = riskLabelFromScore(riskScore);
  return {
    scanId,
    scanType,
    riskScore,
    riskLabel,
    verdict: verdictFromLabel(riskLabel),
    reasons: Array.isArray(reasons) && reasons.length ? reasons : ["No detailed reasons were generated."],
    explanation: explanation || "Be cautious and verify sender details.",
    recommendedAction: recommendedAction || defaultActionByLabel(riskLabel),
    indicators: Array.isArray(indicators) ? indicators : [],
    tactics: Array.isArray(tactics) ? tactics : [],
    confidence: Number.isFinite(Number(confidence)) ? Math.max(0, Math.min(100, Math.round(Number(confidence)))) : 0,
    signals: signals || {},
    meta: {
      model: model || "llama-3.3-70b-versatile",
      latencyMs: Number(latencyMs) || null,
    },
  };
}

export function toLegacyScanResponse(response) {
  return {
    risk_score: response.riskScore,
    verdict: response.riskLabel === "safe" ? "Safe" : response.riskLabel === "dangerous" ? "Scam" : "Suspicious",
    reasons: response.reasons,
    advice: response.explanation,
    indicators: response.indicators || [],
    tactics: response.tactics || [],
    confidence_score: Number.isFinite(Number(response.confidence)) ? Number(response.confidence) : null,
  };
}

function defaultActionByLabel(label) {
  if (label === "dangerous") return "Do not click links or share information. Block and report the sender.";
  if (label === "suspicious") return "Proceed with caution and verify the sender through an official channel.";
  return "Looks relatively safe, but still verify unknown senders before acting.";
}
