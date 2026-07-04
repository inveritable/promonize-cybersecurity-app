import { Linking } from "react-native";

/**
 * Promonize uses a deep-linked review screen as the universal "anything I want
 * to be checked goes here" entry. On iOS this is what an installed Share
 * Extension target would forward into the app via the promonize:// scheme.
 *
 * Even without a separate Share Extension binary, we expose a function the
 * Settings screen can offer ("Test from share sheet") that mimics the entry
 * path so end-to-end behavior can be verified during development.
 */
export type ShareIntakePayload = {
  signal: string;
  source?: string;
};

export function buildReviewDeepLink(payload: ShareIntakePayload): string {
  const params = new URLSearchParams();
  params.set("signal", payload.signal);
  if (payload.source) params.set("source", payload.source);
  return `promonize://review?${params.toString()}`;
}

export async function openLocalReview(payload: ShareIntakePayload): Promise<boolean> {
  try {
    await Linking.openURL(buildReviewDeepLink(payload));
    return true;
  } catch {
    return false;
  }
}

export type ShareIntakeListener = (payload: ShareIntakePayload) => void;

const listeners = new Set<ShareIntakeListener>();

export function subscribeShareIntake(listener: ShareIntakeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function parsePayloadFromUrl(url: string): ShareIntakePayload | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "promonize:") return null;
    if (parsed.host !== "review" && parsed.pathname !== "/review") return null;
    const signal = parsed.searchParams.get("signal");
    if (!signal) return null;
    return { signal, source: parsed.searchParams.get("source") || undefined };
  } catch {
    return null;
  }
}

export function startShareIntakeBridge(): () => void {
  const handler = ({ url }: { url: string }) => {
    const payload = parsePayloadFromUrl(url);
    if (!payload) return;
    listeners.forEach((listener) => {
      try {
        listener(payload);
      } catch {
        /* ignore listener errors */
      }
    });
  };
  const sub = Linking.addEventListener("url", handler);
  void Linking.getInitialURL().then((initial) => {
    if (initial) handler({ url: initial });
  });
  return () => {
    sub.remove();
  };
}
