import type { InterceptionEvent } from "./interceptionEvents";

export type VoiceResult = {
  title: string;
  actionTaken: string;
  reasonLine: string;
};

export function narrateInterception(event: InterceptionEvent): VoiceResult {
  const kindLabel =
    event.kind === "url"
      ? "link"
      : event.kind === "notification"
        ? "message"
        : event.kind === "call"
          ? "call"
          : event.kind === "send"
            ? "clipboard"
            : event.kind;

  const severity =
    event.severity === "dangerous"
      ? "High risk"
      : event.severity === "suspicious"
        ? "Suspicious"
        : "Safe";

  const action =
    event.decision && event.decision.length > 0
      ? event.decision
      : event.kind === "url"
        ? "Blocked link"
        : event.kind === "call"
          ? "Screened call"
          : event.kind === "notification"
            ? "Held notification"
            : event.kind === "send"
              ? "Held send"
              : "Intercepted";

  const reason =
    typeof event.summary === "string" && event.summary.length > 0
      ? event.summary
      : `${severity} ${kindLabel} activity detected.`;

  return {
    title: `${severity} ${kindLabel} interception`,
    actionTaken: action,
    reasonLine: reason,
  };
}