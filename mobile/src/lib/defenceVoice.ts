import type { InterceptionEvent } from "./interceptionEvents";

export type DefenceNarration = {
  title: string;
  reason: string;
  /** Compact line for live-detection cards, e.g. "Reason: impersonation + urgency language". */
  reasonLine: string;
  actionTaken: string;
};

/** Builds a short "Reason: …" line from visible text (summary, preview, signals). */
export function buildReasonLineFromSignals(text: string): string {
  const compact = compactSignalsFromText(text);
  return `Reason: ${compact}`;
}

function compactSignalsFromText(text: string): string {
  const lower = text.toLowerCase();
  const signals: string[] = [];
  if (/(urgent|act now|immediately|final warning|last chance|expires)/.test(lower)) {
    signals.push("urgency language");
  }
  if (/(bank|support|government|irs|apple|microsoft|paypal|delivery|courier|boss|manager)/.test(lower)) {
    signals.push("impersonation");
  }
  if (/(password|otp|seed phrase|private key|recovery phrase|verification code)/.test(lower)) {
    signals.push("credential harvesting");
  }
  if (/(gift card|bitcoin|crypto|wire transfer|refund|send money)/.test(lower)) {
    signals.push("payment pressure");
  }
  if (/(afraid|fear|account locked|suspend|penalty|emergency|family)/.test(lower)) {
    signals.push("fear-based pressure");
  }
  if (signals.length === 0) return "suspicious persuasion patterns";
  return signals.slice(0, 3).join(" + ");
}

function inferReasonFromText(text: string): string {
  const lower = text.toLowerCase();
  const signals: string[] = [];
  if (/(urgent|act now|immediately|final warning|last chance|expires)/.test(lower)) {
    signals.push("urgency pressure");
  }
  if (/(bank|support|government|irs|apple|microsoft|paypal|delivery|courier)/.test(lower)) {
    signals.push("impersonation cues");
  }
  if (/(password|otp|seed phrase|private key|recovery phrase|verification code)/.test(lower)) {
    signals.push("secret-request language");
  }
  if (/(gift card|bitcoin|crypto|wire transfer|refund)/.test(lower)) {
    signals.push("payment manipulation");
  }
  if (signals.length === 0) return "It shows suspicious persuasion patterns.";
  if (signals.length === 1) return `It uses ${signals[0]}.`;
  return `It uses ${signals[0]} and ${signals[1]}.`;
}

function actionFromDecision(decision?: string): string {
  if (decision === "block" || decision === "cancel") return "Blocked";
  if (decision === "warn") return "Warned";
  if (decision === "proceed") return "Allowed by user";
  if (decision === "analyze") return "Escalated for analysis";
  return "Analyzed";
}

export function narrateInterception(event: InterceptionEvent): DefenceNarration {
  const kind = event.kind;
  const blocked = event.decision === "block" || event.decision === "cancel";
  const title =
    kind === "url"
      ? blocked
        ? "Blocked a phishing attempt"
        : "Suspicious link flagged"
      : kind === "notification"
        ? "Analyzed notification content"
        : kind === "send"
          ? "Detected sensitive send attempt"
          : kind === "sms"
            ? "Detected risky message"
            : "Protection event";

  const source = [event.summary, event.preview, event.primarySignal].filter(Boolean).join(" ");
  const reasonLine = buildReasonLineFromSignals(source);
  const reason =
    event.summary && event.summary.length > 10
      ? `This looks like a scam trying to rush you into acting. ${inferReasonFromText(source)}`
      : inferReasonFromText(source);

  return {
    title,
    reason,
    reasonLine,
    actionTaken: actionFromDecision(event.decision),
  };
}

export function humanizeRelativeTime(isoOrEpoch: string | number): string {
  const ts = typeof isoOrEpoch === "number" ? isoOrEpoch : new Date(isoOrEpoch).getTime();
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}