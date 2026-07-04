import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeEventEmitter, Platform } from "react-native";
import { addLiveDetection, type LiveDetection } from "./liveDetections";
import { narrateInterception } from "./guardianVoice";
import { recordTelemetry } from "./shieldTelemetry";
import { queueShieldEvent } from "./phoneShield";
import type { RiskAttribution, RiskSurface } from "./riskContract";

export type InterceptionEvent = {
  kind: string;
  riskScore: number;
  severity: "safe" | "suspicious" | "dangerous" | string;
  summary: string;
  createdAt: number;
  url?: string;
  sourcePackage?: string;
  preview?: string;
  title?: string;
  primarySignal?: string;
  payloadKey?: string;
  decision?: string;
  /** New unified-contract fields (optional for back-compat). */
  surface?: RiskSurface | string;
  attribution?: RiskAttribution | string;
  modelVersion?: string;
  confidence?: number;
  contractVersion?: number;
  latencyMs?: number;
};

export type ShieldStateEvent = {
  accessibilityRunning: boolean;
  notificationListenerRunning: boolean;
  foregroundRunning: boolean;
};

const HISTORY_KEY = "promonize_interceptions_v1";
const HISTORY_LIMIT = 100;

export async function appendInterception(event: InterceptionEvent) {
  try {
    const stored = await AsyncStorage.getItem(HISTORY_KEY);
    const list: InterceptionEvent[] = stored ? JSON.parse(stored) : [];
    list.unshift(event);
    if (list.length > HISTORY_LIMIT) list.length = HISTORY_LIMIT;
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    /* non-fatal */
  }
}

export async function loadInterceptions(limit = 25): Promise<InterceptionEvent[]> {
  try {
    const stored = await AsyncStorage.getItem(HISTORY_KEY);
    if (!stored) return [];
    const list = JSON.parse(stored) as InterceptionEvent[];
    return list.slice(0, limit);
  } catch {
    return [];
  }
}

let stateSnapshot: ShieldStateEvent = {
  accessibilityRunning: false,
  notificationListenerRunning: false,
  foregroundRunning: false,
};

export function getCurrentShieldStateSnapshot(): ShieldStateEvent {
  return stateSnapshot;
}

const stateListeners = new Set<(state: ShieldStateEvent) => void>();
export function subscribeShieldState(callback: (state: ShieldStateEvent) => void): () => void {
  stateListeners.add(callback);
  callback(stateSnapshot);
  return () => stateListeners.delete(callback);
}

const interceptionListeners = new Set<(event: InterceptionEvent) => void>();
export function subscribeInterceptions(callback: (event: InterceptionEvent) => void): () => void {
  interceptionListeners.add(callback);
  return () => interceptionListeners.delete(callback);
}

function severityFromScore(score: number): InterceptionEvent["severity"] {
  if (score >= 70) return "dangerous";
  if (score >= 35) return "suspicious";
  return "safe";
}

function toLiveDetection(event: InterceptionEvent): LiveDetection {
  const kind: LiveDetection["kind"] =
    event.kind === "url"
      ? "link"
      : event.kind === "notification" || event.kind === "call"
        ? "message"
        : event.kind === "send"
          ? "clipboard"
          : "demo";
  const voice = narrateInterception(event);
  const severity: LiveDetection["severity"] =
    event.severity === "dangerous" ? "high" : event.severity === "suspicious" ? "medium" : "low";
  return {
    id: `intercept-${event.createdAt}-${event.kind}`,
    kind,
    title: voice.title,
    detail: `Action: ${voice.actionTaken}`,
    reasonLine: voice.reasonLine,
    severity,
    createdAt: new Date(event.createdAt).toISOString(),
  };
}

export function startInterceptionListeners(): () => void {
  if (Platform.OS !== "android") {
    return () => undefined;
  }
  const emitter = new NativeEventEmitter();

  const intercept = emitter.addListener("PromonizeInterception", (raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const evt = raw as Partial<InterceptionEvent>;
    // The native side now ships verdicts that include `surface`, but legacy
    // emitters use `kind`. Keep `kind` as the canonical UI category and use
    // `surface` for telemetry where present.
    const surfaceRaw = (evt as { surface?: string }).surface;
    const surface = typeof surfaceRaw === "string" ? surfaceRaw : undefined;
    const kindFromSurface = surface
      ? surface === "url-open"
        ? "url"
        : surface === "notification"
          ? "notification"
          : surface === "send"
            ? "send"
            : surface === "sms"
              ? "sms"
              : surface === "call"
                ? "call"
                : surface
      : undefined;

    const event: InterceptionEvent = {
      kind: typeof evt.kind === "string" ? evt.kind : kindFromSurface || "unknown",
      riskScore: typeof evt.riskScore === "number" ? evt.riskScore : 0,
      severity:
        typeof evt.severity === "string" && evt.severity.length > 0
          ? evt.severity
          : severityFromScore(typeof evt.riskScore === "number" ? evt.riskScore : 0),
      summary: typeof evt.summary === "string" ? evt.summary : "",
      createdAt: typeof evt.createdAt === "number" ? evt.createdAt : Date.now(),
      url: typeof evt.url === "string" ? evt.url : undefined,
      sourcePackage: typeof evt.sourcePackage === "string" ? evt.sourcePackage : undefined,
      preview: typeof evt.preview === "string" ? evt.preview : undefined,
      title: typeof evt.title === "string" ? evt.title : undefined,
      primarySignal: typeof evt.primarySignal === "string" ? evt.primarySignal : undefined,
      payloadKey: typeof evt.payloadKey === "string" ? evt.payloadKey : undefined,
      decision: typeof evt.decision === "string" ? evt.decision : undefined,
      surface: surface as RiskSurface | undefined,
      attribution: typeof evt.attribution === "string" ? (evt.attribution as RiskAttribution) : undefined,
      modelVersion: typeof (evt as { modelVersion?: string }).modelVersion === "string"
        ? (evt as { modelVersion?: string }).modelVersion
        : undefined,
      confidence: typeof (evt as { confidence?: number }).confidence === "number"
        ? (evt as { confidence?: number }).confidence
        : undefined,
      contractVersion: typeof (evt as { contractVersion?: number }).contractVersion === "number"
        ? (evt as { contractVersion?: number }).contractVersion
        : undefined,
      latencyMs: typeof (evt as { latencyMs?: number }).latencyMs === "number"
        ? (evt as { latencyMs?: number }).latencyMs
        : undefined,
    };

    void appendInterception(event);
    void recordTelemetry({
      kind: event.kind,
      riskScore: event.riskScore,
      severity: event.severity,
      decision: event.decision || null,
      sourcePackage: event.sourcePackage || null,
      timestamp: event.createdAt,
      latencyMs: event.latencyMs,
      attribution: event.attribution,
      surface: event.surface,
      modelVersion: event.modelVersion,
      confidence: event.confidence,
    });

    if (event.kind === "url" || event.kind === "notification" || event.kind === "send" || event.kind === "call") {
      try {
        void addLiveDetection(toLiveDetection(event));
      } catch {
        /* non-fatal */
      }
      queueShieldEvent({
        type: event.kind === "url" ? "url" : event.kind === "call" ? "call" : "sms",
        payload: {
          url: event.url,
          sourcePackage: event.sourcePackage,
          preview: event.preview,
          title: event.title,
        },
        riskScore: event.riskScore,
        summary: event.summary,
      });
    }

    interceptionListeners.forEach((fn) => {
      try {
        fn(event);
      } catch {
        /* listener errors should not crash the bridge */
      }
    });
  });

  const stateSub = emitter.addListener("PromonizeShieldState", (raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const next: ShieldStateEvent = {
      accessibilityRunning: Boolean((raw as ShieldStateEvent).accessibilityRunning),
      notificationListenerRunning: Boolean((raw as ShieldStateEvent).notificationListenerRunning),
      foregroundRunning: Boolean((raw as ShieldStateEvent).foregroundRunning),
    };
    stateSnapshot = next;
    stateListeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        /* listener errors should not crash the bridge */
      }
    });
  });

  return () => {
    intercept.remove();
    stateSub.remove();
  };
}
