import { consumeAssistantQuota } from "../services/usageQuota.js";

/**
 * Enforces a per-user daily cap on assistant chat endpoints.
 * Default: 50 messages/day UTC (ASSISTANT_DAILY_QUOTA).
 */
export async function checkAssistantQuota(req, res, next) {
  try {
    const result = await consumeAssistantQuota(req.userId);
    if (!result.allowed) {
      return res.status(429).json({
        error: `Daily assistant limit reached (${result.limit} messages). Resets at midnight UTC.`,
        code: "ASSISTANT_DAILY_QUOTA",
        used: result.used,
        limit: result.limit,
        resetsAt: result.resetsAt,
      });
    }
    req.assistantQuota = result;
    return next();
  } catch (error) {
    console.error("Assistant quota check failed:", error);
    return res.status(500).json({ error: "Could not verify usage quota" });
  }
}
