import { Alert } from "react-native";

export type InterventionReason = {
  title: string;
  detail: string;
};

export function hasUrl(text: string) {
  return /https?:\/\/|www\./i.test(text);
}

export function hasLikelyCryptoAddress(text: string) {
  const value = text.trim();
  if (!value) return false;
  return (
    /\b0x[a-fA-F0-9]{40}\b/.test(value) ||
    /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/.test(value) ||
    /\bbc1[a-zA-HJ-NP-Z0-9]{20,80}\b/i.test(value) ||
    /\bT[a-zA-Z0-9]{33}\b/.test(value) ||
    /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(value)
  );
}

export function detectSensitiveSendSignals(text: string): InterventionReason[] {
  const value = text.trim();
  if (!value) return [];
  const reasons: InterventionReason[] = [];
  if (/\b(password|passcode|pin|otp|verification code|one[- ]time code)\b/i.test(value)) {
    reasons.push({
      title: "Authentication secret detected",
      detail: "Sharing passwords, PINs, or OTP codes can lead to account takeover.",
    });
  }
  if (/\b(private key|seed phrase|recovery phrase|mnemonic)\b/i.test(value)) {
    reasons.push({
      title: "Wallet secret detected",
      detail: "Crypto recovery data should never be shared in messages.",
    });
  }
  if (/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/.test(value) || /\b\d{13,19}\b/.test(value)) {
    reasons.push({
      title: "Financial/identity pattern detected",
      detail: "This looks like sensitive personal or payment information.",
    });
  }
  return reasons;
}

export function ensureUrlScheme(url: string) {
  const value = url.trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^www\./i.test(value)) return `https://${value}`;
  return value;
}

type ConfirmArgs = {
  title: string;
  message: string;
  proceedText?: string;
  cancelText?: string;
};

export function confirmIntervention(args: ConfirmArgs): Promise<boolean> {
  const { title, message, proceedText = "Proceed anyway", cancelText = "Cancel" } = args;
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelText, style: "cancel", onPress: () => resolve(false) },
      { text: proceedText, style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}
