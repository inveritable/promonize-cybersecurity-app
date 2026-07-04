import { Linking, PermissionsAndroid, Platform } from "react-native";
import { API_BASE_URL } from "./analysis";
import { supabase } from "./supabase";
import { nativeAllowlistPayload, nativeGetAllowlist, nativeGetProtectionState, nativeRemoveAllowlist } from "./phoneShieldNative";
import { recordTelemetry } from "./shieldTelemetry";
import {
  DEFAULT_SURFACE_THRESHOLDS,
  decisionFor,
  makeVerdict,
  severityFromScore,
  type RiskAttribution,
  type RiskSignal,
  type RiskSurface,
  type RiskVerdict,
  type ThresholdPair,
} from "./riskContract";

/** Backwards-compatible alias for the old surface enum. */
export type InterceptionSurface = RiskSurface;

export const SURFACE_THRESHOLDS: Record<InterceptionSurface, ThresholdPair> = {
  ...DEFAULT_SURFACE_THRESHOLDS,
};

let activeThresholdOffset = 0;
export function setThresholdOffset(offset: number) {
  if (!Number.isFinite(offset)) return;
  activeThresholdOffset = Math.max(-10, Math.min(10, offset));
}

export function getThresholdOffset(): number {
  return activeThresholdOffset;
}

export function getEffectiveThreshold(surface: InterceptionSurface): ThresholdPair {
  const base = SURFACE_THRESHOLDS[surface];
  return {
    warn: Math.max(0, Math.min(100, base.warn + activeThresholdOffset)),
    block: Math.max(0, Math.min(100, base.block + activeThresholdOffset)),
  };
}

function adjustedThresholds(): Record<RiskSurface, ThresholdPair> {
  const out = { ...DEFAULT_SURFACE_THRESHOLDS };
  (Object.keys(out) as RiskSurface[]).forEach((k) => {
    out[k] = getEffectiveThreshold(k);
  });
  return out;
}

export function decisionForSurface(surface: InterceptionSurface, riskScore: number): "block" | "warn" | "allow" {
  return decisionFor(surface, riskScore, adjustedThresholds());
}

export type AllowlistEntry = { key: string };
export async function listAllowlist(): Promise<AllowlistEntry[]> {
  const items = await nativeGetAllowlist();
  return items.map((key) => ({ key }));
}
export function addAllowlistEntry(key: string) {
  nativeAllowlistPayload(key);
}
export function removeAllowlistEntry(key: string) {
  nativeRemoveAllowlist(key);
}

export type ShieldEventType = "sms" | "call" | "url" | "device";
export type ShieldSeverity = "safe" | "suspicious" | "dangerous";

export type ShieldEvent = {
  type: ShieldEventType;
  payload: Record<string, unknown>;
  riskScore: number;
  severity: ShieldSeverity;
  summary: string;
  createdAt: string;
};

export type ShieldPermissionState = {
  sms: boolean;
  calls: boolean;
  /** POST_NOTIFICATIONS — Promonize's own alerts. */
  notifications: boolean;
  /** Accessibility service — cross-app URL guard (Android). */
  accessibility?: boolean;
  /** Notification listener — scam notification guard (Android). */
  notificationListener?: boolean;
  /** Display over other apps — warning overlay (Android). */
  overlay?: boolean;
};

export type UrlPrecheckResult = {
  ok: boolean;
  riskScore: number;
  verdict: string;
  reasons: string[];
  explanation: string;
  action: string;
};

export type ShieldStatus = {
  status: "active" | "warning" | "degraded";
  suspiciousCount: number;
  dangerousCount: number;
  latest: {
    id: string;
    createdAt: string;
    type: ShieldEventType | string;
    riskScore: number;
    severity: ShieldSeverity | string;
    summary: string;
  } | null;
};

const eventQueue: ShieldEvent[] = [];
const urlPrecheckCache = new Map<string, { result: UrlPrecheckResult; cachedAt: number; attribution: RiskAttribution }>();
const redirectExpansionCache = new Map<string, { expandedUrl: string; cachedAt: number }>();
const URL_PRECHECK_CACHE_TTL_MS = 15 * 60 * 1000;
const REDIRECT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const URL_PRECHECK_TIMEOUT_MS = 900;
const REDIRECT_EXPAND_TIMEOUT_MS = 1500;

export const shieldFlags = {
  enabled: process.env.EXPO_PUBLIC_PHONE_SHIELD_ENABLED !== "false",
  deviceScanEnabled: process.env.EXPO_PUBLIC_PHONE_SHIELD_DEVICE_SCAN_ENABLED !== "false",
  urlGuardEnabled: process.env.EXPO_PUBLIC_PHONE_SHIELD_URL_GUARD_ENABLED !== "false",
};

function toSeverity(score: number): ShieldSeverity {
  if (score >= 70) return "dangerous";
  if (score >= 30) return "suspicious";
  return "safe";
}

const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "rb.gy",
  "cutt.ly",
  "rebrand.ly",
  "is.gd",
  "ow.ly",
  "buff.ly",
  "goo.gl",
  "shorturl.at",
  "lnk.to",
]);

function canonicalizeHostname(host: string): string {
  const lower = host.trim().toLowerCase();
  if (lower.startsWith("www.")) return lower.slice(4);
  return lower;
}

function normalizeUrlInput(url: string) {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^www\./i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

/**
 * Canonical key used for caching: lowercased scheme + canonical hostname +
 * pathname + search (no fragment, no trailing slash). This way
 * `https://Foo.com/bar/` and `https://www.foo.com/bar` share a cache slot.
 */
function canonicalCacheKey(url: string): string {
  try {
    const u = new URL(normalizeUrlInput(url));
    const host = canonicalizeHostname(u.hostname);
    const path = u.pathname.replace(/\/$/, "") || "/";
    return `${u.protocol.toLowerCase()}//${host}${path}${u.search.toLowerCase()}`;
  } catch {
    return url.toLowerCase();
  }
}

function isShortener(url: string): boolean {
  try {
    const u = new URL(normalizeUrlInput(url));
    const host = canonicalizeHostname(u.hostname);
    return SHORTENER_HOSTS.has(host);
  } catch {
    return false;
  }
}

/**
 * Best-effort redirect expander: HEADs the URL and follows the `Location`
 * header so the verdict applies to the FINAL destination (which is what
 * users actually land on). Cached for 6h.
 */
async function expandRedirect(url: string): Promise<string> {
  if (!isShortener(url)) return url;
  const key = canonicalCacheKey(url);
  const cached = redirectExpansionCache.get(key);
  if (cached && Date.now() - cached.cachedAt < REDIRECT_CACHE_TTL_MS) {
    return cached.expandedUrl;
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REDIRECT_EXPAND_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
    });
    const finalUrl = response.url || url;
    redirectExpansionCache.set(key, { expandedUrl: finalUrl, cachedAt: Date.now() });
    return finalUrl;
  } catch {
    return url;
  } finally {
    clearTimeout(timeoutId);
  }
}

function getCachedUrlVerdict(url: string): UrlPrecheckResult | null {
  const key = canonicalCacheKey(url);
  const cached = urlPrecheckCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > URL_PRECHECK_CACHE_TTL_MS) {
    urlPrecheckCache.delete(key);
    return null;
  }
  return cached.result;
}

function putCachedUrlVerdict(url: string, result: UrlPrecheckResult, attribution: RiskAttribution) {
  urlPrecheckCache.set(canonicalCacheKey(url), { result, cachedAt: Date.now(), attribution });
}

const HEURISTIC_MODEL_VERSION = "js-heuristic-1.0.0";

function buildHeuristicVerdict(url: string): UrlPrecheckResult {
  const normalized = normalizeUrlInput(url);
  let score = 0;
  const reasons: string[] = [];
  let host = "";
  let protocol = "";
  let pathAndQuery = "";

  try {
    const parsed = new URL(normalized);
    host = canonicalizeHostname(parsed.hostname);
    protocol = parsed.protocol.toLowerCase();
    pathAndQuery = `${parsed.pathname}${parsed.search}`.toLowerCase();
  } catch {
    return {
      ok: false,
      riskScore: 75,
      verdict: "Suspicious",
      reasons: ["The link format is unusual or malformed."],
      explanation: "Avoid opening malformed links unless you can verify the sender.",
      action: "Do not open this link.",
    };
  }

  if (protocol !== "https:") {
    score += 12;
    reasons.push("This link is not using HTTPS.");
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    score += 35;
    reasons.push("The link uses a raw IP address instead of a trusted domain.");
  }

  if (host.includes("xn--")) {
    score += 35;
    reasons.push("The domain uses punycode, which is often abused for impersonation.");
  }

  if (/(^|\.)((bit\.ly)|(tinyurl\.com)|(t\.co)|(rb\.gy)|(cutt\.ly)|(rebrand\.ly))$/.test(host)) {
    score += 28;
    reasons.push("The link uses a URL shortener that can hide the destination.");
  }

  if (/(verify|login|reset|wallet|seed|mnemonic|urgent|suspend|gift|crypto|airdrop)/i.test(pathAndQuery)) {
    score += 24;
    reasons.push("The URL contains urgency/account/crypto keywords often seen in scams.");
  }

  if (host.split(".").length >= 5) {
    score += 10;
    reasons.push("The domain structure is unusually deep.");
  }

  const riskScore = Math.max(0, Math.min(100, score));
  return {
    ok: riskScore < 70,
    riskScore,
    verdict: riskScore >= 70 ? "Suspicious" : riskScore >= 35 ? "Use caution" : "Likely safe",
    reasons: reasons.length ? reasons : ["No major local risk signals detected."],
    explanation:
      riskScore >= 70
        ? "This link has multiple phishing-like signals."
        : riskScore >= 35
          ? "This link has some risk signals. Verify sender and destination."
          : "No major local signals detected.",
    action: riskScore >= 70 ? "Do not open this link." : "Proceed only if you trust the source.",
  };
}

export async function getShieldPermissions(): Promise<ShieldPermissionState> {
  if (Platform.OS !== "android") {
    return { sms: false, calls: false, notifications: false };
  }

  const smsRead = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
  const callRead = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG);
  const postNotifications = Platform.Version >= 33
    ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    : true;

  const native = await nativeGetProtectionState();

  return {
    sms: smsRead,
    calls: callRead,
    notifications: postNotifications,
    accessibility: native.accessibilityEnabled,
    notificationListener: native.notificationListenerEnabled,
    overlay: native.overlayPermission,
  };
}

export async function requestShieldPermissions(): Promise<ShieldPermissionState> {
  if (Platform.OS !== "android") {
    return { sms: false, calls: false, notifications: false };
  }

  await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_SMS,
    PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
    PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  ]);

  return getShieldPermissions();
}

export function queueShieldEvent(event: Omit<ShieldEvent, "createdAt" | "severity"> & { severity?: ShieldSeverity }) {
  const normalized: ShieldEvent = {
    ...event,
    severity: event.severity || toSeverity(event.riskScore),
    createdAt: new Date().toISOString(),
  };
  eventQueue.unshift(normalized);
  if (eventQueue.length > 100) eventQueue.length = 100;
}

export function getQueuedShieldEvents(limit = 25) {
  return eventQueue.slice(0, Math.max(1, Math.min(100, limit)));
}

export async function flushShieldEvents() {
  if (!eventQueue.length) return;
  const payload = [...eventQueue];

  const response = await fetch(`${API_BASE_URL}/shield/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contractVersion: 1, events: payload }),
  });

  if (!response.ok) {
    throw new Error("Failed to sync shield events");
  }

  eventQueue.length = 0;
}

async function shieldAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const session = supabase ? (await supabase.auth.getSession()).data.session : null;
    const token = session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* best-effort */
  }
  return headers;
}

export async function fetchShieldStatus(): Promise<ShieldStatus> {
  const response = await fetch(`${API_BASE_URL}/shield/status`, {
    headers: await shieldAuthHeaders(),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || "Failed to load shield status");
  }
  return {
    status: payload?.status === "degraded" ? "degraded" : payload?.status === "warning" ? "warning" : "active",
    suspiciousCount: Number(payload?.suspiciousCount || 0),
    dangerousCount: Number(payload?.dangerousCount || 0),
    latest: payload?.latest || null,
  };
}

export async function fetchShieldEvents(limit = 25): Promise<ShieldEvent[]> {
  const response = await fetch(`${API_BASE_URL}/shield/events?limit=${Math.max(1, Math.min(100, limit))}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || "Failed to load shield events");
  }
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return events.map((item: any) => ({
    type: typeof item?.type === "string" ? item.type : "sms",
    payload: item?.payload && typeof item.payload === "object" ? item.payload : {},
    riskScore: Number(item?.riskScore || 0),
    severity: item?.severity === "dangerous" ? "dangerous" : item?.severity === "suspicious" ? "suspicious" : "safe",
    summary: typeof item?.summary === "string" ? item.summary : "",
    createdAt: typeof item?.createdAt === "string" ? item.createdAt : new Date().toISOString(),
  }));
}

export async function scanSmsMessage(text: string, sender: string) {
  const response = await fetch(`${API_BASE_URL}/scan/sms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, sender, eventType: "sms" }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || "SMS scan failed");
  return payload;
}

export async function scanIncomingCall(phoneNumber: string, transcript = "") {
  const response = await fetch(`${API_BASE_URL}/scan/call`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phoneNumber, text: transcript, eventType: "call" }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || "Call scan failed");
  return payload;
}

function recordPrecheckTelemetry(args: {
  attribution: RiskAttribution;
  surface: RiskSurface;
  riskScore: number;
  startedAt: number;
  modelVersion: string;
  confidence?: number;
}) {
  void recordTelemetry({
    kind: `url-precheck-${args.attribution}`,
    riskScore: args.riskScore,
    severity: toSeverity(args.riskScore),
    decision: null,
    sourcePackage: null,
    timestamp: args.startedAt,
    latencyMs: Date.now() - args.startedAt,
    attribution: args.attribution,
    surface: args.surface,
    modelVersion: args.modelVersion,
    confidence: args.confidence,
  });
}

export type PrecheckOptions = {
  /** Skip redirect expansion (e.g. when offline). */
  skipRedirectExpansion?: boolean;
};

/**
 * Hybrid URL precheck.
 *
 * Order:
 *   1. Cache lookup on canonical key (no telemetry penalty for cache hits).
 *   2. Optional redirect expansion for known shorteners — verdict applies to
 *      the FINAL destination so we don't get fooled by `bit.ly/abc -> evil.com`.
 *   3. Heuristic local verdict (always computed; cheap).
 *   4. If heuristic >= 90 we already have a confident verdict and skip the
 *      network call (offline-friendly).
 *   5. Otherwise call the cloud `/scan/url/precheck` endpoint with a strict
 *      timeout. Cloud verdict is BLENDED with local using
 *      `[blendLocalAndCloud]`-style weighting (70/30 today).
 *   6. On timeout/error we fall back to local with `offline_fallback`
 *      attribution so telemetry can show the regression.
 */
export async function precheckUrl(url: string, options: PrecheckOptions = {}): Promise<UrlPrecheckResult> {
  const startedAt = Date.now();
  const normalized = normalizeUrlInput(url);
  const expanded = options.skipRedirectExpansion ? normalized : await expandRedirect(normalized);
  const cached = getCachedUrlVerdict(expanded);
  if (cached) {
    recordPrecheckTelemetry({
      attribution: "cache",
      surface: "url-open",
      riskScore: cached.riskScore,
      startedAt,
      modelVersion: HEURISTIC_MODEL_VERSION,
    });
    return cached;
  }

  const localVerdict = buildHeuristicVerdict(expanded);
  if (localVerdict.riskScore >= 90) {
    putCachedUrlVerdict(expanded, localVerdict, "heuristic_only");
    recordPrecheckTelemetry({
      attribution: "heuristic_only",
      surface: "url-open",
      riskScore: localVerdict.riskScore,
      startedAt,
      modelVersion: HEURISTIC_MODEL_VERSION,
      confidence: 0.85,
    });
    return localVerdict;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), URL_PRECHECK_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL}/scan/url/precheck`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: expanded, contractVersion: 1 }),
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || "URL guard check failed");
    }

    const remoteScore = Number(payload?.risk_score || 0);
    const remoteConfidence =
      typeof payload?.confidence === "number" ? Math.max(0, Math.min(1, payload.confidence)) : 0.85;
    const cloudWeight = 0.5 + 0.5 * remoteConfidence;
    const localWeight = 1 - cloudWeight;
    const blendedScore = Math.round(remoteScore * cloudWeight + localVerdict.riskScore * localWeight);
    const remoteReasons: string[] = Array.isArray(payload?.reasons)
      ? payload.reasons.map((x: unknown) => String(x))
      : [];
    const remoteModelVersion = typeof payload?.model_version === "string" ? payload.model_version : "cloud-1.0.0";
    const remoteVerdict: UrlPrecheckResult = {
      ok: blendedScore < 70,
      riskScore: blendedScore,
      verdict: String(payload?.verdict || (blendedScore >= 70 ? "Suspicious" : "Use caution")),
      reasons: remoteReasons.length ? remoteReasons : localVerdict.reasons,
      explanation: String(payload?.advice || localVerdict.explanation),
      action: blendedScore >= 70 ? "Do not open this link." : "Proceed only if you trust the source.",
    };
    putCachedUrlVerdict(expanded, remoteVerdict, "cloud_escalated");
    recordPrecheckTelemetry({
      attribution: "cloud_escalated",
      surface: "url-open",
      riskScore: remoteVerdict.riskScore,
      startedAt,
      modelVersion: remoteModelVersion,
      confidence: remoteConfidence,
    });
    return remoteVerdict;
  } catch {
    putCachedUrlVerdict(expanded, localVerdict, "offline_fallback");
    recordPrecheckTelemetry({
      attribution: "offline_fallback",
      surface: "url-open",
      riskScore: localVerdict.riskScore,
      startedAt,
      modelVersion: HEURISTIC_MODEL_VERSION,
      confidence: 0.45,
    });
    return localVerdict;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Returns a unified [RiskVerdict] for a URL — preferred over the legacy
 * [UrlPrecheckResult] for new callers.
 */
export async function precheckUrlVerdict(url: string, options: PrecheckOptions = {}): Promise<RiskVerdict> {
  const startedAt = Date.now();
  const result = await precheckUrl(url, options);
  const signals: RiskSignal[] = result.reasons.map((reason, idx) => ({
    id: `url.${idx}`,
    reason,
  }));
  const cacheEntry = urlPrecheckCache.get(canonicalCacheKey(normalizeUrlInput(url)));
  return makeVerdict({
    surface: "url-open",
    riskScore: result.riskScore,
    attribution: cacheEntry?.attribution || "heuristic_only",
    modelVersion: HEURISTIC_MODEL_VERSION,
    signals,
    summary: result.verdict,
    explanation: result.explanation,
    action: result.action,
    threshold: getEffectiveThreshold("url-open"),
    latencyMs: Date.now() - startedAt,
    payload: { url },
  });
}

export async function openUrlWithShield(url: string) {
  if (!shieldFlags.urlGuardEnabled) {
    await Linking.openURL(url);
    return { blocked: false, verdict: "Shield disabled" };
  }

  const verdict = await precheckUrl(url);
  queueShieldEvent({
    type: "url",
    payload: { url },
    riskScore: verdict.riskScore,
    summary: verdict.explanation,
  });

  const decision = decisionForSurface("url-open", verdict.riskScore);
  if (decision === "block") {
    return { blocked: true, verdict: verdict.verdict, detail: verdict };
  }

  await Linking.openURL(url);
  return { blocked: false, verdict: verdict.verdict, detail: verdict };
}
