import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "promonize_live_detections_v1";
const WELCOME_BANNER_KEY = "promonize_live_protection_welcome_v1";

export type LiveDetectionKind = "message" | "link" | "clipboard" | "demo";

export type LiveDetectionSeverity = "high" | "medium" | "low";

export type LiveDetection = {
  id: string;
  kind: LiveDetectionKind;
  title: string;
  detail?: string;
  /** Short "Reason: …" line for cards (real events). Omit for demo rows. */
  reasonLine?: string;
  severity?: LiveDetectionSeverity;
  createdAt: string;
};

function parseStored(raw: string | null): LiveDetection[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is LiveDetection => {
        return (
          row &&
          typeof row === "object" &&
          typeof (row as LiveDetection).id === "string" &&
          typeof (row as LiveDetection).title === "string" &&
          typeof (row as LiveDetection).createdAt === "string" &&
          ((row as LiveDetection).reasonLine === undefined || typeof (row as LiveDetection).reasonLine === "string") &&
          ((row as LiveDetection).severity === undefined ||
            (row as LiveDetection).severity === "high" ||
            (row as LiveDetection).severity === "medium" ||
            (row as LiveDetection).severity === "low")
        );
      })
      .slice(0, 100);
  } catch {
    return [];
  }
}

export async function getLiveDetections(limit = 25): Promise<LiveDetection[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  const rows = parseStored(raw);
  rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return rows.slice(0, Math.max(1, Math.min(100, limit)));
}

export async function addLiveDetection(
  entry: Omit<LiveDetection, "id" | "createdAt"> & { id?: string; createdAt?: string },
): Promise<void> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  const rows = parseStored(raw);
  const id = entry.id || `ld-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const createdAt = entry.createdAt || new Date().toISOString();
  const next: LiveDetection = {
    id,
    kind: entry.kind,
    title: entry.title,
    detail: entry.detail,
    createdAt,
  };
  rows.unshift(next);
  if (rows.length > 100) rows.length = 100;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
}

export async function shouldShowLiveProtectionWelcomeBanner(): Promise<boolean> {
  const v = await AsyncStorage.getItem(WELCOME_BANNER_KEY);
  return v === "1";
}

export async function setLiveProtectionWelcomePending(): Promise<void> {
  await AsyncStorage.setItem(WELCOME_BANNER_KEY, "1");
}

export async function clearLiveProtectionWelcomeBanner(): Promise<void> {
  await AsyncStorage.removeItem(WELCOME_BANNER_KEY);
}
