import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Local, privacy-minded event log for future behavioral / predictive features (Phase 4).
 * No message body — only coarse scan metadata and timestamps.
 */
const STORAGE_KEY = "promonize_behavior_events_v1";
const MAX_EVENTS = 3000;

export type ScanSurface = "home" | "scanner" | "assistant";

export type BehaviorRiskLevel = "low" | "medium" | "high";
export type BehaviorScanType = "text" | "link";

export type BehaviorEventV1 =
  | {
      v: 1;
      kind: "scan_completed";
      ts: string;
      surface: ScanSurface;
      riskLevel: BehaviorRiskLevel;
      scanType: BehaviorScanType;
      hourLocal: number;
      weekday: number;
    }
  | {
      v: 1;
      kind: "onboarding_completed";
      ts: string;
    };

async function loadRaw(): Promise<BehaviorEventV1[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) => row && typeof row === "object" && (row as { v?: unknown }).v === 1) as BehaviorEventV1[];
  } catch {
    return [];
  }
}

async function persist(list: BehaviorEventV1[]) {
  const trimmed = list.length > MAX_EVENTS ? list.slice(list.length - MAX_EVENTS) : list;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
}

export async function appendBehaviorEvent(event: BehaviorEventV1): Promise<void> {
  const next = [...(await loadRaw()), event];
  await persist(next);
}

export async function recordScanCompleted(surface: ScanSurface, riskLevel: BehaviorRiskLevel, scanType: BehaviorScanType) {
  const now = new Date();
  await appendBehaviorEvent({
    v: 1,
    kind: "scan_completed",
    ts: now.toISOString(),
    surface,
    riskLevel,
    scanType,
    hourLocal: now.getHours(),
    weekday: now.getDay(),
  });
}

export async function recordOnboardingCompleted() {
  await appendBehaviorEvent({
    v: 1,
    kind: "onboarding_completed",
    ts: new Date().toISOString(),
  });
}

/** For future dev menu or sync — read-only snapshot. */
export async function readBehaviorEvents(): Promise<BehaviorEventV1[]> {
  return loadRaw();
}

export async function clearBehaviorEventsForDev(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
