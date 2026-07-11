import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { recordScanCompleted, type ScanSurface } from "./behaviorEvents";
import { inferScamTactics, parseTacticsFromPayload, type ScamTactic } from "./scamTactics";
import { supabase } from "./supabase";
import { apiAuthHeaders } from "./apiAuth";

export type { ScanSurface, ScamTactic };

export type RiskLevel = "low" | "medium" | "high";
export type ScanType = "text" | "link";
export type RiskIndicator = {
  key: string;
  title: string;
  description: string;
  severity: "low" | "medium" | "high";
  weight: number;
  source: "ai" | "heuristic" | "reputation" | "community";
};

export interface AnalysisResult {
  id: string;
  timestamp: Date;
  inputText: string;
  scanType: ScanType;
  riskLevel: RiskLevel;
  riskPercentage: number;
  verdict: string;
  reasons: string[];
  explanation: string;
  action: string;
  indicators: RiskIndicator[];
  /** Why it *felt* legitimate — psychology framing, not fear-only. */
  tactics: ScamTactic[];
  confidence: number | null;
}

const HISTORY_KEY = "promonize_history";
const LATEST_SCAN_KEY = "promonize_latest_scan";
function makeLocalId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Production API — always used in release builds so physical devices never hit emulator loopback. */
const PRODUCTION_API_BASE_URL = "https://api.promonize.com";

function isEmulatorOnlyUrl(url: string) {
  return /10\.0\.2\.2|127\.0\.0\.1|localhost/i.test(url);
}

function resolveApiBaseUrl() {
  const extraBase = (
    Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined
  )?.apiBaseUrl?.trim();

  const envBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  const candidate = envBaseUrl || extraBase || "";

  // Release / store APKs must always talk to production — never emulator loopback.
  if (!__DEV__) {
    if (candidate && !isEmulatorOnlyUrl(candidate)) return candidate;
    return PRODUCTION_API_BASE_URL;
  }

  // Dev only: allow local backend / emulator URLs.
  if (candidate) {
    const hostCandidates = [
      (Constants as unknown as { expoConfig?: { hostUri?: string } }).expoConfig?.hostUri,
      (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost,
    ].filter(Boolean) as string[];

    const detectedHost = hostCandidates
      .map((entry) => entry.split(":")[0])
      .find((host) => host && host !== "localhost" && host !== "127.0.0.1");

    if (candidate.includes("10.0.2.2") && detectedHost && detectedHost !== "10.0.2.2") {
      return `http://${detectedHost}:3001`;
    }
    return candidate;
  }

  return "http://10.0.2.2:3001";
}

export const API_BASE_URL = resolveApiBaseUrl();

const API_REQUEST_TIMEOUT_MS = 45_000;

/** POST JSON to the local API with timeout and errors that explain common dev setup mistakes. */
export async function postJson<T = unknown>(path: string, body: object): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: await apiAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: unknown = {};
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch {
        throw new Error(
          `The server did not return valid JSON. Point EXPO_PUBLIC_API_BASE_URL at the Promonize backend (tried ${url}).`,
        );
      }
    } else if (!response.ok) {
      throw new Error(
        `Request failed (${response.status}) with no response body. Start the backend on port 3001 and set GROQ_API_KEY for AI scans.`,
      );
    }
    const p = (payload || {}) as T & { error?: string };
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("Sign in required. Open Settings and sign out, then sign in again.");
      }
      const errMsg = typeof p?.error === "string" && p.error ? p.error : `Request failed (${response.status})`;
      throw new Error(errMsg);
    }
    return p as T;
  } catch (e: unknown) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error(
        `Request timed out after ${API_REQUEST_TIMEOUT_MS / 1000}s. Is the backend running? Trying ${API_BASE_URL}`,
      );
    }
    const msg = e instanceof Error ? e.message : String(e);
    if (
      /Network request failed|Network error|Failed to fetch|ECONNREFUSED|Could not connect|ERR_CONNECTION|Unable to resolve host|time[ -]?out/i.test(
        msg,
      )
    ) {
      throw new Error(
        `Cannot reach the API at ${API_BASE_URL}. Check your internet connection. If this is a release build, reinstall the latest APK from the project.`,
      );
    }
    throw e instanceof Error ? e : new Error(msg);
  } finally {
    clearTimeout(id);
  }
}

export function getRiskColor(riskLevel: RiskLevel) {
  if (riskLevel === "high") return "#C2410C";
  if (riskLevel === "medium") return "#CA8A04";
  return "#0F766E";
}

export function getScanTypeLabel(scanType: ScanType) {
  return scanType === "link" ? "Link Scan" : "Message Scan";
}

export function normalizeScanResult(inputText: string, payload: any, scanType: ScanType): AnalysisResult {
  const riskPercentageRaw = Number(payload?.risk_score);
  const riskPercentage = Number.isFinite(riskPercentageRaw)
    ? Math.max(0, Math.min(100, Math.round(riskPercentageRaw)))
    : 50;
  const riskLevel: RiskLevel = riskPercentage < 30 ? "low" : riskPercentage < 70 ? "medium" : "high";
  const reasons = Array.isArray(payload?.reasons) && payload.reasons.length
    ? payload.reasons.map((reason: unknown) => String(reason))
    : ["No detailed reasons were provided by the API."];
  const advice = typeof payload?.advice === "string" && payload.advice.trim()
    ? payload.advice
    : "Be cautious and verify sender details.";
  const verdict = typeof payload?.verdict === "string" && payload.verdict.trim() ? payload.verdict : "Suspicious";
  const confidenceRaw = Number(payload?.confidence_score);
  const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(100, Math.round(confidenceRaw))) : null;
  const indicators: RiskIndicator[] = Array.isArray(payload?.indicators)
    ? payload.indicators
      .filter((item: any) => item && typeof item === "object")
      .map((item: any) => ({
        key: String(item.key ?? "signal"),
        title: String(item.title ?? "Risk signal"),
        description: String(item.description ?? ""),
        severity: item.severity === "high" ? "high" : item.severity === "low" ? "low" : "medium",
        weight: Number.isFinite(Number(item.weight)) ? Number(item.weight) : 0,
        source:
          item.source === "heuristic" || item.source === "reputation" || item.source === "community"
            ? item.source
            : "ai",
      }))
    : [];

  const fromApi = parseTacticsFromPayload(payload?.tactics);
  const tactics = fromApi.length > 0 ? fromApi : inferScamTactics(inputText, reasons);

  return {
    id: makeLocalId(),
    timestamp: new Date(),
    inputText,
    scanType,
    riskLevel,
    riskPercentage,
    verdict,
    reasons,
    explanation: advice,
    action: getActionByRiskLevel(riskLevel),
    indicators,
    tactics,
    confidence,
  };
}

function parseStoredHistoryItem(item: any): AnalysisResult {
  const reasons = Array.isArray(item?.reasons) ? item.reasons.map((r: unknown) => String(r)) : [];
  const inputText = typeof item?.inputText === "string" ? item.inputText : "";
  const fromStored = parseTacticsFromPayload(item?.tactics);
  const tactics = fromStored.length > 0 ? fromStored : inferScamTactics(inputText, reasons);
  return {
    ...item,
    scanType: item?.scanType === "link" ? "link" : "text",
    timestamp: new Date(item?.timestamp ?? Date.now()),
    indicators: Array.isArray(item?.indicators) ? item.indicators : [],
    tactics,
    confidence: Number.isFinite(Number(item?.confidence)) ? Number(item.confidence) : null,
  };
}

export async function loadHistory(): Promise<AnalysisResult[]> {
  try {
    const history = await AsyncStorage.getItem(HISTORY_KEY);
    if (!history) return [];
    const parsed = JSON.parse(history);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseStoredHistoryItem);
  } catch (error) {
    console.error("Failed to load history:", error);
    return [];
  }
}

export async function saveScanToHistory(result: AnalysisResult, surface: ScanSurface = "home") {
  const updatedHistory = [result, ...(await loadHistory())].slice(0, 50);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updatedHistory));
  await AsyncStorage.setItem(LATEST_SCAN_KEY, JSON.stringify(result));
  await saveScanToSupabase(result);
  void recordScanCompleted(surface, result.riskLevel, result.scanType);
}

export async function overwriteHistory(history: AnalysisResult[]) {
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

export async function loadLatestScan(): Promise<AnalysisResult | null> {
  try {
    const latest = await AsyncStorage.getItem(LATEST_SCAN_KEY);
    if (!latest) return null;
    return parseStoredHistoryItem(JSON.parse(latest));
  } catch (error) {
    console.error("Failed to load latest scan:", error);
    return null;
  }
}

function parseServerHistoryItem(item: any): AnalysisResult {
  const riskScore = Number(item?.risk_score);
  const riskPercentage = Number.isFinite(riskScore) ? Math.max(0, Math.min(100, Math.round(riskScore))) : 50;
  const riskLevel: RiskLevel = riskPercentage < 30 ? "low" : riskPercentage < 70 ? "medium" : "high";
  const inputText = typeof item?.inputText === "string" ? item.inputText : "";
  const reasons =
    Array.isArray(item?.reasons) && item.reasons.length
      ? item.reasons.map((reason: unknown) => String(reason))
      : ["No detailed reasons were provided by the API."];
  const fromApi = parseTacticsFromPayload(item?.tactics);
  const tactics = fromApi.length > 0 ? fromApi : inferScamTactics(inputText, reasons);
  return {
    id: typeof item?.id === "string" && item.id ? item.id : makeLocalId(),
    timestamp: new Date(item?.createdAt ?? Date.now()),
    inputText,
    scanType: item?.scanType === "link" ? "link" : "text",
    riskLevel,
    riskPercentage,
    verdict: typeof item?.verdict === "string" && item.verdict.trim() ? item.verdict : "Suspicious",
    reasons,
    explanation: typeof item?.advice === "string" && item.advice.trim()
      ? item.advice
      : "Be cautious and verify sender details.",
    action: getActionByRiskLevel(riskLevel),
    indicators: Array.isArray(item?.indicators) ? item.indicators : [],
    tactics,
    confidence: Number.isFinite(Number(item?.confidence_score)) ? Number(item.confidence_score) : null,
  };
}

export async function loadHistoryFromServer(): Promise<AnalysisResult[]> {
  if (supabase) return [];
  try {
    const response = await fetch(`${API_BASE_URL}/scan/history`, {
      headers: await apiAuthHeaders(),
    });
    if (!response.ok) throw new Error("History request failed");
    const payload = await response.json();
    const scans = Array.isArray(payload?.scans) ? payload.scans : [];
    return scans.map(parseServerHistoryItem);
  } catch (error) {
    // Network gaps are expected on mobile; treat server history as optional.
    return [];
  }
}

export async function loadHistoryFromSources(): Promise<AnalysisResult[]> {
  const [localHistory, serverHistory, supabaseHistory] = await Promise.all([loadHistory(), loadHistoryFromServer(), loadHistoryFromSupabase()]);
  const merged = new Map<string, AnalysisResult>();
  for (const item of [...supabaseHistory, ...serverHistory, ...localHistory]) {
    const key = `${item.scanType}-${item.inputText}-${item.riskPercentage}-${item.verdict}`;
    if (!merged.has(key)) merged.set(key, item);
  }
  return [...merged.values()].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, 50);
}

export async function deleteHistoryItemFromServer(id: string) {
  if (!supabase) {
    try {
      const response = await fetch(`${API_BASE_URL}/scan/history/${id}`, {
        method: "DELETE",
        headers: await apiAuthHeaders(),
      });
      if (!response.ok && response.status !== 404) throw new Error("Delete request failed");
    } catch {
      // Keep local UX smooth even when backend is briefly unreachable.
    }
  }
  await deleteHistoryItemFromSupabase(id);
}

export async function clearHistoryOnServer() {
  if (!supabase) {
    try {
      const response = await fetch(`${API_BASE_URL}/scan/history`, {
        method: "DELETE",
        headers: await apiAuthHeaders(),
      });
      if (!response.ok) throw new Error("Clear request failed");
    } catch {
      // Keep local UX smooth even when backend is briefly unreachable.
    }
  }
  await clearHistoryOnSupabase();
}

function parseSupabaseHistoryItem(item: Record<string, unknown>): AnalysisResult {
  const riskScore = Number(item?.risk_score);
  const riskPercentage = Number.isFinite(riskScore) ? Math.max(0, Math.min(100, Math.round(riskScore))) : 50;
  const riskLevel: RiskLevel = riskPercentage < 30 ? "low" : riskPercentage < 70 ? "medium" : "high";
  const createdAt = typeof item?.created_at === "string" ? item.created_at : new Date().toISOString();
  const scanType = item?.scan_type === "link" ? "link" : "text";
  const reasons = Array.isArray(item?.reasons)
    ? item.reasons.map((reason) => String(reason))
    : ["No detailed reasons were provided by the API."];
  const explanation = typeof item?.explanation === "string" ? item.explanation : "Be cautious and verify sender details.";
  const action = typeof item?.recommended_action === "string" ? item.recommended_action : getActionByRiskLevel(riskLevel);
  const inputText = typeof item?.input_text === "string" ? item.input_text : "";
  const verdict = typeof item?.verdict === "string" && item.verdict.trim() ? item.verdict : "Suspicious";
  const tactics = inferScamTactics(inputText, reasons);
  return {
    id: typeof item?.id === "string" ? item.id : String(Date.now()),
    timestamp: new Date(createdAt),
    inputText,
    scanType,
    riskLevel,
    riskPercentage,
    verdict,
    reasons,
    explanation,
    action,
    indicators: Array.isArray(item?.indicators) ? (item.indicators as RiskIndicator[]) : [],
    tactics,
    confidence: Number.isFinite(Number(item?.confidence)) ? Number(item.confidence) : null,
  };
}

async function getCurrentUserId() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export async function loadHistoryFromSupabase(): Promise<AnalysisResult[]> {
  try {
    if (!supabase) return [];
    const userId = await getCurrentUserId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from("scan_history")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;
    return Array.isArray(data) ? data.map((row) => parseSupabaseHistoryItem(row as Record<string, unknown>)) : [];
  } catch (error) {
    // Supabase history is additive; fallback gracefully to other sources.
    return [];
  }
}

export async function saveScanToSupabase(result: AnalysisResult) {
  try {
    if (!supabase) return;
    const userId = await getCurrentUserId();
    if (!userId) return;

    const payload = {
      user_id: userId,
      input_text: result.inputText,
      scan_type: result.scanType,
      risk_score: result.riskPercentage,
      verdict: result.verdict,
      reasons: result.reasons,
      explanation: result.explanation,
      recommended_action: result.action,
    };

    const { error } = await supabase.from("scan_history").insert(payload);
    if (error) throw error;
  } catch (error) {
    // Local history remains source of truth when cloud write fails.
  }
}

export async function deleteHistoryItemFromSupabase(id: string) {
  try {
    if (!supabase) return;
    const userId = await getCurrentUserId();
    if (!userId) return;
    const { error } = await supabase.from("scan_history").delete().eq("id", id).eq("user_id", userId);
    if (error) throw error;
  } catch (error) {
    // Best-effort cloud delete only.
  }
}

export async function clearHistoryOnSupabase() {
  try {
    if (!supabase) return;
    const userId = await getCurrentUserId();
    if (!userId) return;
    const { error } = await supabase.from("scan_history").delete().eq("user_id", userId);
    if (error) throw error;
  } catch (error) {
    // Best-effort cloud clear only.
  }
}

export function getActionByRiskLevel(riskLevel: RiskLevel): string {
  if (riskLevel === "high") return "Do not click links or share information. Block and report the sender.";
  if (riskLevel === "medium") return "Proceed with caution and verify the sender through an official channel.";
  return "Looks relatively safe, but still verify unknown senders before acting.";
}
