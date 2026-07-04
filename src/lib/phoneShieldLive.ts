import { NativeEventEmitter } from "react-native";
import { maybePresentCallHighRiskNotification, maybePresentSmsHighRiskNotification } from "./shieldAlerts";
import { flushShieldEvents, queueShieldEvent, scanIncomingCall, scanSmsMessage, shieldFlags } from "./phoneShield";
import { nativeBlockCallerNumber, nativeCacheCallerRisk } from "./phoneShieldNative";

const BLOCK_THRESHOLD = 70;
const WARN_THRESHOLD = 35;

function applyCallerRisk(phoneNumber: string, score: number) {
  const normalized = score;
  nativeCacheCallerRisk(phoneNumber, normalized);
  if (normalized >= BLOCK_THRESHOLD) {
    nativeBlockCallerNumber(phoneNumber);
  }
}

/**
 * Listens for SMS and incoming calls from Android native modules. Runs cloud
 * scans when JS is alive and merges scores with native screening decisions.
 */
export function startPhoneShieldLiveListeners(): () => void {
  if (!shieldFlags.enabled) {
    return () => undefined;
  }

  const emitter = new NativeEventEmitter();
  const smsSub = emitter.addListener(
    "PhoneShieldSms",
    (e: { address?: string; body?: string }) => {
      void handleIncomingSms(e?.address || "", e?.body || "");
    },
  );
  const callSub = emitter.addListener(
    "PhoneShieldCall",
    (e: { phoneNumber?: string; digits?: string; riskScore?: number; summary?: string }) => {
      void handleIncomingCall(e?.phoneNumber || e?.digits || "", typeof e?.riskScore === "number" ? e.riskScore : 0, e?.summary);
    },
  );

  return () => {
    smsSub.remove();
    callSub.remove();
  };
}

async function handleIncomingSms(address: string, body: string) {
  if (!body.trim()) return;
  try {
    const payload = await scanSmsMessage(body, address);
    const score = Number((payload as { risk_score?: number })?.risk_score ?? 0);
    applyCallerRisk(address, score);
    queueShieldEvent({
      type: "sms",
      payload: { from: address, preview: body.slice(0, 200) },
      riskScore: score,
      summary: String((payload as { verdict?: string })?.verdict || "Incoming SMS scanned"),
    });
    void maybePresentSmsHighRiskNotification({
      riskScore: score,
      address,
      preview: body,
    });
    await flushShieldEvents().catch(() => undefined);
  } catch {
    // Native heuristics still cache + notify when offline.
  }
}

async function handleIncomingCall(phoneNumber: string, nativeScore: number, nativeSummary?: string) {
  const digits = phoneNumber.replace(/\D/g, "");
  if (!digits) return;

  let score = nativeScore;
  let summary = nativeSummary || "Incoming call screened";

  try {
    const payload = await scanIncomingCall(phoneNumber);
    const aiScore = Number((payload as { risk_score?: number })?.risk_score ?? 0);
    score = Math.max(score, aiScore);
    if (aiScore > nativeScore) {
      summary = String((payload as { verdict?: string })?.verdict || summary);
    }
  } catch {
    // Native screening already decided; cloud scan is best-effort.
  }

  applyCallerRisk(phoneNumber, score);

  queueShieldEvent({
    type: "call",
    payload: { from: phoneNumber, preview: summary },
    riskScore: score,
    summary,
  });

  void maybePresentCallHighRiskNotification({
    riskScore: score,
    phoneNumber,
    summary,
    blocked: score >= BLOCK_THRESHOLD,
    warned: score >= WARN_THRESHOLD && score < BLOCK_THRESHOLD,
  });

  await flushShieldEvents().catch(() => undefined);
}
