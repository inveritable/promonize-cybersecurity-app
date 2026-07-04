import { runDetection } from "./detectionEngine.js";
import { blendLocalAndCloud, parseRiskVerdict } from "./riskContract.js";
import { storeShieldEvents } from "./shieldStore.js";

const MAX_BATCH = 25;
const URL_RE = /https?:\/\/[^\s<>"']+/i;

function extractFirstUrl(text) {
  const match = String(text || "").match(URL_RE);
  return match ? match[0] : null;
}

function extractScanInput(verdict) {
  const payload = verdict.payload || {};
  const url = typeof payload.url === "string" ? payload.url.trim() : "";
  const preview = typeof payload.preview === "string" ? payload.preview.trim() : "";
  const textField = typeof payload.text === "string" ? payload.text.trim() : "";
  const composite = textField || preview || verdict.summary || "";
  const from = typeof payload.from === "string" ? payload.from.trim() : "";

  if (url) {
    return {
      scanType: "link",
      cleanedText: url,
      primaryLink: url,
      phoneNumber: from || null,
    };
  }

  if (composite) {
    const embedded = extractFirstUrl(composite);
    return {
      scanType: embedded ? "link" : "text",
      cleanedText: composite,
      primaryLink: embedded,
      phoneNumber: from || null,
    };
  }

  return null;
}

function cloudEnabled(modelHints) {
  if (modelHints && modelHints.cloudEscalationEnabled === false) return false;
  return true;
}

function detectionToCloudVerdict(local, detection) {
  const signals = (detection.reasons || []).slice(0, 6).map((reason, idx) => ({
    id: `cloud.reason.${idx}`,
    reason: String(reason),
  }));

  return {
    riskScore: detection.score,
    signals,
    modelVersion: detection.model || "llama-3.3-70b-versatile",
    confidence: Math.max(0.5, Math.min(0.98, (detection.confidence || 75) / 100)),
    explanation: detection.explanation,
  };
}

function shouldReturnRescoredVerdict(local, rescored) {
  if (!rescored) return false;
  if (rescored.attribution === "cloud_escalated") return true;
  return Math.abs(rescored.riskScore - local.riskScore) >= 3;
}

async function persistShieldEvent({ userId, entryId, local, rescored }) {
  const verdict = rescored || local;
  await storeShieldEvents([
    {
      user_id: userId,
      type: local.surface,
      payload: {
        syncEntryId: entryId,
        localRiskScore: local.riskScore,
        localAttribution: local.attribution,
        ...(local.payload || {}),
        ...(rescored ? { cloudRiskScore: rescored.riskScore, cloudAttribution: rescored.attribution } : {}),
      },
      risk_score: verdict.riskScore,
      severity: verdict.severity,
      summary: verdict.summary || local.summary || "",
      source: "native_shield_sync",
    },
  ]);
}

/**
 * Process a native durable-queue batch from ShieldDeepAnalyzer.kt.
 * Returns per-entry { id, status, verdict? } objects for the sync response.
 */
export async function processShieldSyncBatch({ entries, modelHints = {}, userId = null }) {
  const results = [];

  for (const raw of entries.slice(0, MAX_BATCH)) {
    const id = typeof raw?.id === "string" ? raw.id.trim() : "";
    if (!id) {
      results.push({ id: "", status: "rejected" });
      continue;
    }

    const local = parseRiskVerdict(raw?.verdict);
    if (!local) {
      results.push({ id, status: "rejected" });
      continue;
    }

    if (!cloudEnabled(modelHints)) {
      await persistShieldEvent({ userId, entryId: id, local, rescored: null });
      results.push({ id, status: "accepted" });
      continue;
    }

    const scanInput = extractScanInput(local);
    if (!scanInput) {
      await persistShieldEvent({ userId, entryId: id, local, rescored: null });
      results.push({ id, status: "accepted" });
      continue;
    }

    try {
      const detection = await runDetection({
        type: scanInput.scanType,
        cleanedText: scanInput.cleanedText,
        primaryLink: scanInput.primaryLink,
        phoneNumber: scanInput.phoneNumber,
      });

      const cloud = detectionToCloudVerdict(local, detection);
      const rescored = blendLocalAndCloud(local, cloud);
      await persistShieldEvent({ userId, entryId: id, local, rescored });

      const result = { id, status: "accepted" };
      if (shouldReturnRescoredVerdict(local, rescored)) {
        result.verdict = rescored;
      }
      results.push(result);
    } catch (error) {
      console.error(`Shield sync entry ${id} cloud escalation failed:`, error);
      // Accept without rescoring so the native queue drains; local verdict stands.
      await persistShieldEvent({ userId, entryId: id, local, rescored: null });
      results.push({ id, status: "accepted" });
    }
  }

  return results;
}

/** Best-effort user id from Authorization: Bearer <jwt> (unverified payload decode). */
export function extractOptionalUserId(req) {
  const header = req.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    const parts = match[1].split(".");
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
