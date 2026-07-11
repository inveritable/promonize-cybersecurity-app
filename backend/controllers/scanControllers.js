import { AIResponseFormatError, answerFollowUpQuestion, answerGeneralQuestion } from "../services/aiService.js";
import {
  clearScanHistory,
  deleteScanHistoryItem,
  insertAssistantActivity,
  listScanHistory,
  findNumberReputation,
} from "../services/dbStore.js";
import { executeScanPipeline } from "../services/scanPipeline.js";
import { toLegacyScanResponse } from "../services/responseBuilder.js";
import { mergeScamFloor } from "../services/scamPatternScore.js";
import { readShieldEvents, storeShieldEvent, storeShieldEvents } from "../services/shieldStore.js";
import { getShieldFlags as resolveShieldFlags } from "../services/shieldFlags.js";
import { processShieldSyncBatch } from "../services/shieldDeepSync.js";

function scanOptions(req) {
  return { userId: req.userId || null };
}

function createErrorResponse(err, res) {
  console.error(err);

  if (err instanceof AIResponseFormatError) {
    return res.status(502).json({
      error: "Analysis service returned an invalid response. Please try again.",
    });
  }

  if (err instanceof Error && err.message === "Missing GROQ_API_KEY") {
    return res.status(500).json({ error: "Server is missing GROQ_API_KEY." });
  }

  // Groq SDK / fetch errors often carry status + error.message
  const status = Number(err?.status || err?.statusCode || 0);
  const groqMsg =
    (typeof err?.error?.message === "string" && err.error.message) ||
    (typeof err?.message === "string" && err.message) ||
    "";

  if (status === 401 || /invalid api key|incorrect api key|unauthorized/i.test(groqMsg)) {
    return res.status(502).json({ error: "AI provider rejected the API key. Check GROQ_API_KEY on the server." });
  }
  if (status === 429 || /rate limit|quota/i.test(groqMsg)) {
    return res.status(429).json({ error: "AI provider rate limit hit. Try again in a minute." });
  }
  if (status === 400 || /model|deprecat/i.test(groqMsg)) {
    return res.status(502).json({ error: groqMsg.slice(0, 180) || "AI model request failed." });
  }

  return res.status(500).json({
    error: groqMsg && groqMsg !== "Scan failed" ? `Scan failed: ${groqMsg.slice(0, 160)}` : "Scan failed",
  });
}

function withScamPatternFloor(response, text) {
  const legacy = toLegacyScanResponse(response);
  const merged = mergeScamFloor(legacy.risk_score, text);
  if (merged <= legacy.risk_score) return legacy;
  return {
    ...legacy,
    risk_score: merged,
    verdict: merged >= 70 ? "Likely scam" : merged >= 30 ? "Suspicious" : legacy.verdict,
  };
}

export async function scanText(req, res) {
  try {
    const result = await executeScanPipeline({ ...req.body, scanType: "text" }, "manual", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(toLegacyScanResponse(result.response));
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function scanLink(req, res) {
  try {
    const result = await executeScanPipeline({ ...req.body, scanType: "link" }, "manual", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(toLegacyScanResponse(result.response));
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function scanSms(req, res) {
  try {
    const text = typeof req.body?.text === "string" ? req.body.text : "";
    const result = await executeScanPipeline({ ...req.body, eventType: "sms", scanType: "text" }, "phone_shield", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(withScamPatternFloor(result.response, text));
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function scanCall(req, res) {
  try {
    const phoneNumber = typeof req.body?.phoneNumber === "string" ? req.body.phoneNumber.trim() : "";
    const transcript = typeof req.body?.text === "string" ? req.body.text : "";
    const syntheticText = transcript || (phoneNumber ? `Incoming call from ${phoneNumber}` : "Incoming call");
    const result = await executeScanPipeline(
      { ...req.body, eventType: "call", scanType: "text", text: syntheticText, phoneNumber },
      "phone_shield",
      scanOptions(req),
    );
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(withScamPatternFloor(result.response, syntheticText));
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function precheckUrl(req, res) {
  try {
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }

    const result = await executeScanPipeline({ scanType: "link", text: url, url }, "url_guard", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(toLegacyScanResponse(result.response));
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function assistantReply(req, res) {
  try {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const scan = req.body?.scan;

    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }

    if (!scan || typeof scan !== "object") {
      return res.status(400).json({ error: "Scan context is required" });
    }

    const answer = await answerFollowUpQuestion(question, scan);
    try {
      await insertAssistantActivity({
        question,
        answer,
        scan_id: typeof scan?.id === "string" ? scan.id : null,
        verdict: typeof scan?.verdict === "string" ? scan.verdict : null,
        risk_score: Number.isFinite(Number(scan?.riskPercentage))
          ? Math.max(0, Math.min(100, Math.round(Number(scan.riskPercentage))))
          : null,
      });
    } catch (activityError) {
      console.error("assistant activity log failed:", activityError);
    }
    return res.json({ answer });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function assistantChat(req, res) {
  try {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const lastScan = req.body?.lastScan;

    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }

    const answer = await answerGeneralQuestion(
      question,
      lastScan && typeof lastScan === "object" ? lastScan : null,
    );
    try {
      await insertAssistantActivity({
        question,
        answer,
        scan_id: typeof lastScan?.id === "string" ? lastScan.id : null,
        verdict: typeof lastScan?.verdict === "string" ? lastScan.verdict : null,
        risk_score: Number.isFinite(Number(lastScan?.riskPercentage))
          ? Math.max(0, Math.min(100, Math.round(Number(lastScan.riskPercentage))))
          : null,
      });
    } catch (activityError) {
      console.error("assistant activity log failed:", activityError);
    }
    return res.json({ answer });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function getHistory(req, res) {
  try {
    const limit = Number.parseInt(String(req.query?.limit ?? "50"), 10);
    const history = await listScanHistory(limit, req.userId);
    const scans = history.map((item) => ({
      id: item.id,
      createdAt: item.created_at,
      inputText: item.input_text,
      scanType: item.scan_type,
      risk_score: item.risk_score,
      verdict: item.verdict,
      reasons: item.reasons,
      advice: item.explanation,
    }));
    return res.json({ scans });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function deleteHistoryItem(req, res) {
  try {
    const id = typeof req.params?.id === "string" ? req.params.id : "";
    if (!id) {
      return res.status(400).json({ error: "History item id is required" });
    }

    const removed = await deleteScanHistoryItem(id, req.userId);
    if (!removed) {
      return res.status(404).json({ error: "History item not found" });
    }

    return res.status(204).send();
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function clearHistory(req, res) {
  try {
    await clearScanHistory(req.userId);
    return res.status(204).send();
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function ingestShieldEvents(req, res) {
  try {
    const events = Array.isArray(req.body?.events) ? req.body.events : [];
    if (!events.length) {
      return res.status(400).json({ error: "events[] is required" });
    }
    const sanitized = events.map((item) => ({
      user_id: req.userId,
      type: typeof item?.type === "string" ? item.type : "unknown",
      payload: item?.payload && typeof item.payload === "object" ? item.payload : {},
      risk_score: Number.isFinite(Number(item?.riskScore)) ? Math.max(0, Math.min(100, Number(item.riskScore))) : 0,
      severity: typeof item?.severity === "string" ? item.severity : "safe",
      summary: typeof item?.summary === "string" ? item.summary : "",
      source: "mobile_shield",
    }));
    await storeShieldEvents(sanitized);
    return res.status(202).json({ ok: true, ingested: sanitized.length });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function addShieldEvent(req, res) {
  try {
    const type = typeof req.body?.type === "string" ? req.body.type : "unknown";
    const payload = req.body?.payload && typeof req.body.payload === "object" ? req.body.payload : {};
    const riskScore = Number.isFinite(Number(req.body?.riskScore)) ? Math.max(0, Math.min(100, Number(req.body.riskScore))) : 0;
    const severity = typeof req.body?.severity === "string" ? req.body.severity : "safe";
    const summary = typeof req.body?.summary === "string" ? req.body.summary : "";
    const saved = await storeShieldEvent({
      user_id: req.userId,
      type,
      payload,
      risk_score: riskScore,
      severity,
      summary,
      source: "manual",
    });
    return res.status(201).json({ event: saved });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function getShieldEvents(req, res) {
  try {
    const limit = Number.parseInt(String(req.query?.limit ?? "50"), 10);
    const events = await readShieldEvents(limit, req.userId);
    return res.json({
      events: events.map((item) => ({
        id: item.id,
        createdAt: item.created_at,
        type: item.event_type || item.type,
        payload: item.payload,
        riskScore: item.risk_score,
        severity: item.severity,
        summary: item.summary,
      })),
    });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function syncShieldEvents(req, res) {
  try {
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entries.length) {
      return res.status(400).json({ error: "entries[] is required" });
    }
    if (entries.length > 25) {
      return res.status(400).json({ error: "entries[] exceeds max batch size of 25" });
    }

    const userId = req.userId;
    const results = await processShieldSyncBatch({
      entries,
      modelHints: req.body?.modelHints && typeof req.body.modelHints === "object" ? req.body.modelHints : {},
      userId,
    });

    return res.status(200).json({
      contractVersion: 1,
      results,
    });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function getShieldStatus(req, res) {
  try {
    const userId = req.userId;
    const recentEvents = await readShieldEvents(25, userId);
    const suspiciousCount = recentEvents.filter((item) => Number(item.risk_score) >= 30).length;
    const dangerousCount = recentEvents.filter((item) => Number(item.risk_score) >= 70).length;
    const latest = recentEvents[0] || null;
    return res.json({
      status: dangerousCount > 0 ? "degraded" : suspiciousCount > 0 ? "warning" : "active",
      suspiciousCount,
      dangerousCount,
      latest: latest
        ? {
          id: latest.id,
          createdAt: latest.created_at,
          type: latest.event_type || latest.type,
          riskScore: latest.risk_score,
          severity: latest.severity,
          summary: latest.summary,
        }
        : null,
    });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function getShieldFlags(req, res) {
  try {
    return res.json(resolveShieldFlags());
  } catch (err) {
    return createErrorResponse(err, res);
  }
}

export async function checkNumberReputation(req, res) {
  try {
    const phoneNumber = typeof req.query?.phoneNumber === "string" ? req.query.phoneNumber.trim() : "";
    if (!phoneNumber) {
      return res.status(400).json({ error: "phoneNumber query is required" });
    }
    const data = await findNumberReputation(phoneNumber);
    return res.json({
      found: Boolean(data),
      severity: data?.severity || "safe",
      reportCount: Number(data?.report_count || 0),
      lastReportedAt: data?.last_reported_at || null,
    });
  } catch (err) {
    return createErrorResponse(err, res);
  }
}
