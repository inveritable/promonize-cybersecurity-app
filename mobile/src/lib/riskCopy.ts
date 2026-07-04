import type { AnalysisResult, RiskLevel } from "./analysis";

/** Plain-language severity (icon + label, not legal advice). */
export function plainVerdictLabel(level: RiskLevel): string {
  if (level === "high") return "Likely scam";
  if (level === "medium") return "Uncertain — check carefully";
  return "Looks fine";
}

export function verdictAccessibilityLabel(level: RiskLevel): string {
  if (level === "high") return "Likely scam. High risk.";
  if (level === "medium") return "Uncertain. Medium risk. Check carefully.";
  return "Looks fine. Lower risk.";
}

/** One-line next step from API or sensible default. */
export function nextStepLine(result: AnalysisResult): string {
  const a = result.action?.trim();
  if (a) return a;
  if (result.riskLevel === "high") return "Do not pay, install apps, or tap links. Verify through an official channel you already use.";
  if (result.riskLevel === "medium") return "Slow down. Confirm who sent this before you act.";
  return "Stay skeptical of urgency and unknown senders.";
}

export const SCAN_DISCLAIMER =
  "Heuristics + model estimate — not legal or financial advice. When in doubt, verify offline.";
