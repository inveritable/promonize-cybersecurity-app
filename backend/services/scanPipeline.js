import { randomUUID } from "node:crypto";
import { normalizeInput } from "./inputHandler.js";
import { insertScanHistory } from "./dbStore.js";
import { runDetection } from "./detectionEngine.js";
import { detectPsychologyTactics } from "./psychologyTactics.js";
import { buildScanResponse } from "./responseBuilder.js";

export async function executeScanPipeline(payload, source = "manual", options = {}) {
  const userId = typeof options.userId === "string" ? options.userId : null;
  const normalized = normalizeInput(payload);
  if (!normalized.cleanedText && !normalized.primaryLink) {
    return { error: "Text is required", status: 400 };
  }

  const scanType = normalized.type === "conversation" ? "text" : normalized.type;
  const detection = await runDetection({
    type: scanType,
    cleanedText: normalized.cleanedText,
    primaryLink: normalized.primaryLink,
    phoneNumber: normalized.phoneNumber,
  });

  let record;
  try {
    record = await insertScanHistory({
      user_id: userId,
      source,
      scan_type: scanType,
      input_text: normalized.cleanedText,
      normalized_input: normalized.cleanedText,
      risk_score: detection.score,
      risk_label: detection.score >= 70 ? "dangerous" : detection.score >= 30 ? "suspicious" : "safe",
      verdict: detection.score >= 70 ? "Likely scam" : detection.score >= 30 ? "Suspicious" : "Safe",
      reasons: detection.reasons,
      explanation: detection.explanation,
      recommended_action: detection.score >= 70
        ? "Do not click links or share information. Block and report the sender."
        : detection.score >= 30
          ? "Proceed with caution and verify through an official channel."
          : "Looks relatively safe, but still verify unknown senders before acting.",
      model_name: detection.model,
      latency_ms: detection.latencyMs,
    });
  } catch (historyError) {
    console.error("insertScanHistory failed (non-fatal):", historyError);
    record = {
      id: randomUUID(),
      recommended_action: detection.score >= 70
        ? "Do not click links or share information. Block and report the sender."
        : detection.score >= 30
          ? "Proceed with caution and verify through an official channel."
          : "Looks relatively safe, but still verify unknown senders before acting.",
    };
  }

  const tactics = detectPsychologyTactics(normalized.cleanedText, detection.reasons);

  const response = buildScanResponse({
    scanId: record.id,
    scanType,
    score: detection.score,
    reasons: detection.reasons,
    explanation: detection.explanation,
    recommendedAction: record.recommended_action,
    indicators: detection.indicators,
    confidence: detection.confidence,
    signals: detection.signals,
    model: detection.model,
    latencyMs: detection.latencyMs,
    tactics,
  });

  return { response };
}
