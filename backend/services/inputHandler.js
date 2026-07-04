function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function detectInputType(payload = {}) {
  if (payload?.eventType === "sms") return "sms";
  if (payload?.eventType === "call") return "call";
  if (Array.isArray(payload?.conversation) && payload.conversation.length > 0) return "conversation";
  if (typeof payload?.scanType === "string" && payload.scanType === "link") return "link";
  const text = trimText(payload?.text || payload?.inputText);
  if (/https?:\/\//i.test(text)) return "link";
  return "text";
}

export function extractLinks(text) {
  const matches = String(text || "").match(/https?:\/\/[^\s]+/gi);
  return Array.isArray(matches) ? matches : [];
}

export function normalizeInput(payload = {}) {
  const type = detectInputType(payload);
  const text = trimText(payload?.text || payload?.inputText);
  const conversation = Array.isArray(payload?.conversation)
    ? payload.conversation.map((msg) => trimText(typeof msg === "string" ? msg : msg?.text)).filter(Boolean)
    : [];
  const combinedText = type === "conversation" ? conversation.join("\n") : text;
  const cleanedText = combinedText.replace(/\s+/g, " ").trim();
  const links = extractLinks(cleanedText);
  const primaryLink = payload?.url ? trimText(payload.url) : links[0] || "";
  return {
    type,
    rawText: combinedText,
    cleanedText,
    links,
    primaryLink,
    phoneNumber: trimText(payload?.phoneNumber),
  };
}
