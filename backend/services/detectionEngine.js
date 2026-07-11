import { analyzeText, resolveGroqModel } from "./aiService.js";
import { findDomainReputation, findNumberReputation } from "./dbStore.js";

function safeHostname(urlString) {
  try {
    const url = new URL(urlString);
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function heuristicSignals(text, linkHost, numberReputation, domainReputation) {
  const lower = String(text || "").toLowerCase();
  const urgency = /\b(urgent|immediately|asap|now|limited time|final warning)\b/i.test(lower);
  const credentialRequest = /\b(password|otp|verification code|pin|bank details|wallet)\b/i.test(lower);
  const paymentScam = /\b(gift card|itunes card|google play|wire transfer|western union|moneygram)\b/i.test(lower);
  const govImpersonation = /\b(irs|social security|ssn|medicare|arrest warrant)\b/i.test(lower);
  const remoteAccess = /\b(anydesk|teamviewer|remote access|screen share)\b/i.test(lower);
  const suspiciousDomain = Boolean(domainReputation);
  const suspiciousHostPattern = Boolean(linkHost && /(login|verify|secure|update|account)/i.test(linkHost));
  const reportedNumber = Boolean(numberReputation);
  return {
    urgency,
    credentialRequest,
    paymentScam,
    govImpersonation,
    remoteAccess,
    suspiciousDomain,
    suspiciousHostPattern,
    reportedNumber,
  };
}

function heuristicBoost(signals, numberReputation) {
  let boost = 0;
  if (signals.suspiciousDomain) boost += 25;
  if (signals.suspiciousHostPattern) boost += 12;
  if (signals.urgency) boost += 10;
  if (signals.credentialRequest) boost += 15;
  if (signals.paymentScam) boost += 35;
  if (signals.govImpersonation && signals.urgency) boost += 30;
  if (signals.remoteAccess) boost += 30;
  if (signals.reportedNumber) {
    boost += numberReputation?.severity === "dangerous" ? 25 : 15;
  }
  return boost;
}

function buildIndicators({ signals, host, domainReputation, numberReputation, aiScore }) {
  const indicators = [];
  if (signals.suspiciousDomain) {
    indicators.push({
      key: "phishing_domain_match",
      title: "Known phishing domain",
      description: host ? `${host} appears in reputation data.` : "Domain appears in reputation data.",
      severity: "high",
      weight: 25,
      source: "reputation",
    });
  }
  if (signals.reportedNumber) {
    indicators.push({
      key: "reported_number",
      title: "Previously reported sender",
      description: `This number has prior reports (${numberReputation?.severity || "suspicious"}).`,
      severity: numberReputation?.severity === "dangerous" ? "high" : "medium",
      weight: numberReputation?.severity === "dangerous" ? 25 : 15,
      source: "community",
    });
  }
  if (signals.credentialRequest) {
    indicators.push({
      key: "credential_request",
      title: "Sensitive data requested",
      description: "Message asks for credentials, OTP, PIN, or wallet/bank details.",
      severity: "high",
      weight: 15,
      source: "heuristic",
    });
  }
  if (signals.urgency) {
    indicators.push({
      key: "urgency_language",
      title: "Pressure/urgency language",
      description: "Uses urgency phrases to force quick action.",
      severity: "medium",
      weight: 10,
      source: "heuristic",
    });
  }
  if (signals.suspiciousHostPattern) {
    indicators.push({
      key: "suspicious_host_pattern",
      title: "Suspicious link pattern",
      description: "Link host contains common phishing lure words (verify, secure, account, update).",
      severity: "medium",
      weight: 12,
      source: "heuristic",
    });
  }

  indicators.push({
    key: "ai_risk_assessment",
    title: "AI content assessment",
    description: `Language model base score: ${Math.max(0, Math.min(100, Math.round(Number(aiScore) || 50)))}/100.`,
    severity: Number(aiScore) >= 70 ? "high" : Number(aiScore) >= 30 ? "medium" : "low",
    weight: Math.max(5, Math.min(20, Math.round((Number(aiScore) || 50) / 5))),
    source: "ai",
  });

  return indicators.sort((a, b) => b.weight - a.weight);
}

export async function runDetection({ type, cleanedText, primaryLink, phoneNumber }) {
  const startedAt = Date.now();
  const aiMode = type === "link" ? "link" : "text";
  const aiResult = await analyzeText(primaryLink || cleanedText, aiMode);

  const host = type === "link" ? safeHostname(primaryLink || cleanedText) : null;
  const [domainReputation, numberReputation] = await Promise.all([
    host ? findDomainReputation(host) : Promise.resolve(null),
    phoneNumber ? findNumberReputation(phoneNumber) : Promise.resolve(null),
  ]);
  const signals = heuristicSignals(cleanedText, host, numberReputation, domainReputation);
  const boost = heuristicBoost(signals, numberReputation);
  const baseScore = Number(aiResult.risk_score || 50);
  const score = Math.max(0, Math.min(100, baseScore + boost));
  const indicators = buildIndicators({
    signals,
    host,
    domainReputation,
    numberReputation,
    aiScore: baseScore,
  });
  const confidence = Math.max(50, Math.min(98, 55 + indicators.length * 6 + (boost >= 20 ? 8 : 0)));

  const reasons = [...(aiResult.reasons || [])];
  if (signals.suspiciousDomain) reasons.push("Domain appears on phishing reputation list.");
  if (signals.suspiciousHostPattern) reasons.push("Link host contains common phishing lure keywords.");
  if (signals.reportedNumber) reasons.push("Phone number has prior scam reports.");
  if (signals.urgency && !reasons.some((r) => /urgent|pressure/i.test(r))) reasons.push("Urgency language detected.");
  if (signals.credentialRequest && !reasons.some((r) => /credential|password|code/i.test(r))) {
    reasons.push("Request for credentials or sensitive codes detected.");
  }

  return {
    score,
    reasons,
    explanation: aiResult.advice,
    indicators,
    confidence,
    signals,
    model: resolveGroqModel(),
    latencyMs: Date.now() - startedAt,
  };
}
