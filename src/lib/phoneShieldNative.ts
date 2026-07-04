import { NativeModules, Platform } from "react-native";

export type NativeRuntimeConfigPatch = {
  apiBaseUrl?: string | null;
  authToken?: string | null;
  thresholdOffset?: number;
  localModelEnabled?: boolean;
  cloudEscalationEnabled?: boolean;
  modelVersionOverride?: string | null;
};

export type NativeRuntimeConfigSnapshot = {
  apiBaseUrl: string | null;
  hasAuthToken: boolean;
  thresholdOffset: number;
  localModelEnabled: boolean;
  cloudEscalationEnabled: boolean;
  fallbackToHeuristic: boolean;
  modelVersionOverride: string | null;
};

type PhoneShieldNativeModule = {
  addBlockedNumber: (raw: string) => void;
  removeBlockedNumber: (raw: string) => void;
  clearBlockedNumbers: () => void;
  setBlockedNumbers: (numbers: string[]) => void;
  cacheNumberRisk: (raw: string, riskScore: number) => void;
  requestCallScreeningRole: () => Promise<boolean>;
  getProtectionState: () => Promise<{
    accessibilityEnabled: boolean;
    notificationListenerEnabled: boolean;
    foregroundServiceRunning: boolean;
    overlayPermission: boolean;
    foregroundDesired: boolean;
  }>;
  openAccessibilitySettings: () => void;
  openNotificationListenerSettings: () => void;
  openOverlayPermissionSettings: () => void;
  startForegroundProtection: () => void;
  stopForegroundProtection: () => void;
  setNotificationListenerEnabled: (enabled: boolean) => void;
  allowlistPayload: (key: string) => void;
  removeAllowlist: (key: string) => void;
  getAllowlist: () => Promise<string[]>;
  drainBufferedEvents: () => void;
  setRuntimeConfig: (config: NativeRuntimeConfigPatch) => void;
  getRuntimeConfig: () => Promise<NativeRuntimeConfigSnapshot>;
  getQueueDepth: () => Promise<number>;
  flushNativeQueue: () => void;
  clearNativeQueue: () => void;
  resetFallbackFlag: () => void;
};

function getNative(): PhoneShieldNativeModule | null {
  if (Platform.OS !== "android") return null;
  const mod = NativeModules.PhoneShield as Partial<PhoneShieldNativeModule> | undefined;
  if (!mod?.addBlockedNumber) return null;
  return mod as PhoneShieldNativeModule;
}

export function nativeBlockCallerNumber(raw: string) {
  getNative()?.addBlockedNumber(raw);
}

export function nativeCacheCallerRisk(raw: string, riskScore: number) {
  getNative()?.cacheNumberRisk(raw, Math.round(riskScore));
}

export async function nativeRequestCallScreeningRole(): Promise<boolean> {
  const mod = getNative();
  if (!mod?.requestCallScreeningRole) return false;
  try {
    return Boolean(await mod.requestCallScreeningRole());
  } catch {
    return false;
  }
}

export function isNativePhoneShieldAvailable(): boolean {
  return getNative() != null;
}

export type NativeProtectionState = {
  accessibilityEnabled: boolean;
  notificationListenerEnabled: boolean;
  foregroundServiceRunning: boolean;
  overlayPermission: boolean;
  foregroundDesired: boolean;
};

const FALLBACK_STATE: NativeProtectionState = {
  accessibilityEnabled: false,
  notificationListenerEnabled: false,
  foregroundServiceRunning: false,
  overlayPermission: false,
  foregroundDesired: false,
};

export async function nativeGetProtectionState(): Promise<NativeProtectionState> {
  const mod = getNative();
  if (!mod?.getProtectionState) return FALLBACK_STATE;
  try {
    return await mod.getProtectionState();
  } catch {
    return FALLBACK_STATE;
  }
}

export function nativeOpenAccessibilitySettings() {
  getNative()?.openAccessibilitySettings();
}

export function nativeOpenNotificationListenerSettings() {
  getNative()?.openNotificationListenerSettings();
}

export function nativeOpenOverlayPermissionSettings() {
  getNative()?.openOverlayPermissionSettings();
}

export function nativeStartForegroundProtection() {
  getNative()?.startForegroundProtection();
}

export function nativeStopForegroundProtection() {
  getNative()?.stopForegroundProtection();
}

export function nativeSetNotificationListenerEnabled(enabled: boolean) {
  getNative()?.setNotificationListenerEnabled(enabled);
}

export function nativeAllowlistPayload(key: string) {
  getNative()?.allowlistPayload(key);
}

export function nativeRemoveAllowlist(key: string) {
  getNative()?.removeAllowlist(key);
}

export async function nativeGetAllowlist(): Promise<string[]> {
  const mod = getNative();
  if (!mod?.getAllowlist) return [];
  try {
    return await mod.getAllowlist();
  } catch {
    return [];
  }
}

export function nativeDrainBufferedEvents() {
  getNative()?.drainBufferedEvents();
}

export function nativeSetRuntimeConfig(patch: NativeRuntimeConfigPatch) {
  const mod = getNative();
  if (!mod?.setRuntimeConfig) return;
  try {
    mod.setRuntimeConfig(patch);
  } catch {
    /* native runtime config is best-effort */
  }
}

const FALLBACK_RUNTIME_CONFIG: NativeRuntimeConfigSnapshot = {
  apiBaseUrl: null,
  hasAuthToken: false,
  thresholdOffset: 0,
  localModelEnabled: true,
  cloudEscalationEnabled: true,
  fallbackToHeuristic: false,
  modelVersionOverride: null,
};

export async function nativeGetRuntimeConfig(): Promise<NativeRuntimeConfigSnapshot> {
  const mod = getNative();
  if (!mod?.getRuntimeConfig) return FALLBACK_RUNTIME_CONFIG;
  try {
    return await mod.getRuntimeConfig();
  } catch {
    return FALLBACK_RUNTIME_CONFIG;
  }
}

export async function nativeGetQueueDepth(): Promise<number> {
  const mod = getNative();
  if (!mod?.getQueueDepth) return 0;
  try {
    return Number((await mod.getQueueDepth()) || 0);
  } catch {
    return 0;
  }
}

export function nativeFlushQueue() {
  getNative()?.flushNativeQueue();
}

export function nativeClearQueue() {
  getNative()?.clearNativeQueue();
}

export function nativeResetFallbackFlag() {
  getNative()?.resetFallbackFlag();
}
