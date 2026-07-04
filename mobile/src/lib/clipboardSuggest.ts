import AsyncStorage from "@react-native-async-storage/async-storage";

/** User dismissed this exact clipboard payload — don't re-prompt until clipboard changes. */
const SKIP_HASH_KEY = "promonize_clipboard_suggest_skip_hash_v1";

/** Small stable fingerprint; no crypto dependency. */
export function hashClipboardPayload(text: string): string {
  let h = 5381;
  const cap = Math.min(text.length, 2000);
  for (let i = 0; i < cap; i += 1) {
    h = (h << 5) + h + text.charCodeAt(i);
  }
  return `${text.length}:${h >>> 0}`;
}

/** Long text or obvious URL — worth offering a scan, without being noisy on short clips. */
export function shouldSuggestForClipboard(text: string): boolean {
  const t = text.trim();
  if (t.length < 20) return false;
  if (t.length > 48_000) return false;
  if (/https?:\/\/|www\.\S+/i.test(t)) return true;
  return t.length >= 48;
}

export async function getClipboardSuggestSkipHash(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(SKIP_HASH_KEY);
  } catch {
    return null;
  }
}

export async function setClipboardSuggestSkipHash(hash: string): Promise<void> {
  await AsyncStorage.setItem(SKIP_HASH_KEY, hash);
}

export async function clearClipboardSuggestSkip(): Promise<void> {
  await AsyncStorage.removeItem(SKIP_HASH_KEY);
}
