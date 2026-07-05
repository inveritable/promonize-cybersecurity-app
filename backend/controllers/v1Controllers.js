import { AIResponseFormatError, answerFollowUpQuestion } from "../services/aiService.js";
import {
  clearScanHistory,
  deleteScanHistoryItem,
  insertAssistantActivity,
  insertUserReport,
  listScanHistory,
  upsertReportedNumber,
} from "../services/dbStore.js";
import { executeScanPipeline } from "../services/scanPipeline.js";

function sendError(err, res) {
  console.error(err);
  if (err instanceof AIResponseFormatError) {
    return res.status(502).json({ error: "Analysis service returned an invalid response. Please try again." });
  }
  if (err instanceof Error && err.message === "Missing GROQ_API_KEY") {
    return res.status(500).json({ error: "Server is missing GROQ_API_KEY." });
  }
  return res.status(500).json({ error: "Request failed" });
}

function scanOptions(req) {
  return { userId: req.userId || null };
}

export async function scanTextV1(req, res) {
  try {
    const result = await executeScanPipeline({ ...req.body, scanType: "text" }, "manual", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(result.response);
  } catch (err) {
    return sendError(err, res);
  }
}

export async function scanLinkV1(req, res) {
  try {
    const result = await executeScanPipeline({ ...req.body, scanType: "link" }, "manual", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(result.response);
  } catch (err) {
    return sendError(err, res);
  }
}

export async function scanLiveV1(req, res) {
  try {
    const eventType = typeof req.body?.eventType === "string" ? req.body.eventType : "";
    if (eventType !== "sms" && eventType !== "call") {
      return res.status(400).json({ error: "eventType must be sms or call" });
    }
    const result = await executeScanPipeline(req.body, eventType === "sms" ? "live_sms" : "live_call", scanOptions(req));
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(result.response);
  } catch (err) {
    return sendError(err, res);
  }
}

export async function chatV1(req, res) {
  try {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const scan = req.body?.scan;
    if (!question) return res.status(400).json({ error: "Question is required" });
    if (!scan || typeof scan !== "object") return res.status(400).json({ error: "Scan context is required" });
    const answer = await answerFollowUpQuestion(question, scan);
    await insertAssistantActivity({
      question,
      answer,
      scan_id: typeof scan?.scanId === "string" ? scan.scanId : null,
      verdict: typeof scan?.verdict === "string" ? scan.verdict : null,
      risk_score: Number.isFinite(Number(scan?.riskScore)) ? Math.round(Number(scan.riskScore)) : null,
    });
    return res.json({ answer });
  } catch (err) {
    return sendError(err, res);
  }
}

export async function getHistoryV1(req, res) {
  try {
    const limit = Number.parseInt(String(req.query?.limit ?? "50"), 10);
    const scans = await listScanHistory(limit, req.userId);
    return res.json({ scans });
  } catch (err) {
    return sendError(err, res);
  }
}

export async function deleteHistoryV1(req, res) {
  try {
    const id = typeof req.params?.id === "string" ? req.params.id : "";
    if (!id) return res.status(400).json({ error: "History item id is required" });
    const removed = await deleteScanHistoryItem(id, req.userId);
    if (!removed) return res.status(404).json({ error: "History item not found" });
    return res.status(204).send();
  } catch (err) {
    return sendError(err, res);
  }
}

export async function clearHistoryV1(req, res) {
  try {
    await clearScanHistory(req.userId);
    return res.status(204).send();
  } catch (err) {
    return sendError(err, res);
  }
}

export async function reportV1(req, res) {
  try {
    const reportType = typeof req.body?.reportType === "string" ? req.body.reportType.trim() : "";
    const scanId = typeof req.body?.scanId === "string" ? req.body.scanId : null;
    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : null;
    const phoneNumber = typeof req.body?.phoneNumber === "string" ? req.body.phoneNumber.trim() : "";
    if (!reportType) return res.status(400).json({ error: "reportType is required" });

    const report = await insertUserReport({
      user_id: req.userId,
      scan_id: scanId,
      report_type: reportType,
      notes,
    });

    if (phoneNumber) {
      await upsertReportedNumber(phoneNumber, reportType === "confirmed_scam" ? "dangerous" : "suspicious");
    }

    return res.status(201).json({ reportId: report.id });
  } catch (err) {
    return sendError(err, res);
  }
}
