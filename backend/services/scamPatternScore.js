/**
 * Deterministic floor scores for obvious scam patterns. Merged with AI scores
 * so phone-shield paths block reliably even when the model under-scores.
 */
export function scoreScamPatterns(text) {
  const lower = String(text || "").toLowerCase();
  let score = 0;

  if (/\b(gift card|itunes card|google play card|steam card|prepaid card)\b/.test(lower)) {
    score = Math.max(score, 78);
  }
  if (
    /\b(irs|social security|ssn|medicare|immigration|deportation)\b/.test(lower) &&
    /\b(urgent|immediately|arrest|warrant|suspend|owe|payment|final warning)\b/.test(lower)
  ) {
    score = Math.max(score, 82);
  }
  if (/\b(anydesk|teamviewer|remote access|screen share|ultraviewer)\b/.test(lower)) {
    score = Math.max(score, 75);
  }
  if (/\b(wire transfer|western union|moneygram|bitcoin|crypto wallet|zelle)\b/.test(lower)) {
    score = Math.max(score, 72);
  }
  if (/\b(verify (your )?account|account (will be )?locked|click (here )?to verify)\b/.test(lower)) {
    score = Math.max(score, 68);
  }
  if (/\b(lottery|prize winner|you(?:'ve| have) won|claim your)\b/.test(lower)) {
    score = Math.max(score, 70);
  }

  return score;
}

export function mergeScamFloor(aiScore, text) {
  const floor = scoreScamPatterns(text);
  const merged = Math.max(Number(aiScore) || 0, floor);
  return merged;
}
