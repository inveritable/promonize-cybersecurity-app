import Groq from "groq-sdk";

/**
 * Default model for scans + assistant.
 * Requires Llama 4 Scout enabled in Groq org settings (compound depends on it).
 * Override with GROQ_MODEL if needed.
 */
export const DEFAULT_GROQ_MODEL = "groq/compound";

export function resolveGroqModel() {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

export class AIResponseFormatError extends Error {
  constructor(message = "AI returned invalid JSON") {
    super(message);
    this.name = "AIResponseFormatError";
  }
}

function getGroqClient() {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("Missing GROQ_API_KEY");
  }
  return new Groq({ apiKey: process.env.GROQ_API_KEY });
}

function isCompoundModel(model) {
  return String(model || "").startsWith("groq/compound");
}

/**
 * Shared chat completion for Promonize.
 * stream stays off so we can parse full replies.
 * Optional GROQ_COMPOUND_TOOLS=1 enables compound_custom tools (can 413 on some plans).
 */
async function createGroqCompletion({ messages, maxTokens = 1024, jsonMode = false }) {
  const model = resolveGroqModel();
  const groq = getGroqClient();

  /** @type {Record<string, unknown>} */
  const body = {
    model,
    messages,
    temperature: 1,
    max_tokens: maxTokens,
    top_p: 1,
    stream: false,
  };

  const enableTools =
    process.env.GROQ_COMPOUND_TOOLS === "1" ||
    process.env.GROQ_COMPOUND_TOOLS === "true";
  if (isCompoundModel(model) && enableTools) {
    body.compound_custom = {
      tools: {
        enabled_tools: ["web_search", "code_interpreter", "visit_website"],
      },
    };
  }

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  try {
    return await groq.chat.completions.create(/** @type {any} */ (body));
  } catch (error) {
    const detail = error?.error?.message || error?.message || "Groq request failed";
    const wrapped = new Error(detail);
    wrapped.status = error?.status || error?.statusCode;
    wrapped.error = error?.error;
    throw wrapped;
  }
}

function extractJSON(text) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function normalizeResult(parsed) {
  const scoreNumber = Number(parsed?.risk_score);
  const risk_score = Number.isFinite(scoreNumber)
    ? Math.max(0, Math.min(100, Math.round(scoreNumber)))
    : 50;
  const verdictOptions = new Set(["Safe", "Suspicious", "Scam"]);
  const verdict = verdictOptions.has(parsed?.verdict) ? parsed.verdict : "Suspicious";
  const reasons = Array.isArray(parsed?.reasons) && parsed.reasons.length > 0
    ? parsed.reasons.map((item) => String(item))
    : ["AI response unclear"];
  const advice = typeof parsed?.advice === "string" && parsed.advice.trim().length > 0
    ? parsed.advice
    : "Be cautious";

  return { risk_score, verdict, reasons, advice };
}

function buildPrompt(text, inputType = "text") {
  const subject = inputType === "link" ? "link or URL" : "message";
  const label = inputType === "link" ? "Link" : "Message";

  return `
Analyze this ${subject} for scam and phishing risk. Respond ONLY in JSON:

{
  "risk_score": number,
  "verdict": "Safe" | "Suspicious" | "Scam",
  "reasons": ["reason"],
  "advice": "text"
}

${label}:
"${text}"
`;
}

export async function analyzeText(text, inputType = "text") {
  const prompt = buildPrompt(text, inputType);

  const response = await createGroqCompletion({
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1024,
    jsonMode: true,
  });

  const content = response.choices?.[0]?.message?.content;
  const parsed = typeof content === "string" ? extractJSON(content) : null;

  if (!parsed) {
    throw new AIResponseFormatError();
  }

  return normalizeResult(parsed);
}

export async function answerFollowUpQuestion(question, scan) {
  const prompt = `
You are Promonize, a scam-safety assistant. Answer the user's follow-up question about a recent scam scan.

Rules:
- Be practical, calm, and concise.
- Base the answer on the scan result provided below.
- If the scan suggests risk, explain why in plain language.
- If the user asks whether they should trust it, give a direct recommendation.
- Do not invent facts beyond the provided scan context.
- Do not use markdown lists unless necessary.

Scan context:
${JSON.stringify(scan, null, 2)}

User question:
${question}
`;

  const response = await createGroqCompletion({
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1024,
  });

  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new AIResponseFormatError("AI returned an empty follow-up answer");
  }

  return content.trim();
}

export async function answerGeneralQuestion(question, lastScan = null) {
  const scanBlock =
    lastScan && typeof lastScan === "object"
      ? `\nOptional recent scan context (only reference if the user is asking about it):\n${JSON.stringify(lastScan, null, 2)}\n`
      : "";

  const prompt = `
You are Promonize, a calm scam-safety assistant inside a mobile app.

App facts (use when relevant):
- Home shows protection status, quick scans, live detections, and recent activity.
- Assistant analyzes suspicious messages/links and answers follow-up questions.
- History stores past scan verdicts.
- Settings controls live protection, monitor scope (messages, links, clipboard), and sensitivity.
- Live protection on Android can screen SMS/calls in native builds (not Expo Go).
- Premium/Family unlock auto-protection, custom sensitivity, deeper explanations, and family mode.

Rules:
- Be practical, warm, and concise (2–5 short paragraphs max).
- For scam questions without pasted content, explain what to send or how to verify safely.
- For casual chat, respond naturally but stay helpful; offer to review suspicious content.
- Do not invent scan results; if no scan context exists, do not claim something is safe or dangerous.
- No markdown unless a short bullet list genuinely helps.
${scanBlock}
User message:
${question}
`;

  const response = await createGroqCompletion({
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1024,
  });

  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new AIResponseFormatError("AI returned an empty chat answer");
  }

  return content.trim();
}

