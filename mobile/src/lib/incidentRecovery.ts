export type IncidentCategoryId =
  | "payment_sent"
  | "gift_card_crypto"
  | "credentials_shared"
  | "identity_docs"
  | "remote_access"
  | "unauthorized_charge";

export type RecoveryStep = {
  id: string;
  title: string;
  detail: string;
  urgent?: boolean;
};

export type DisputeTemplate = {
  id: string;
  label: string;
  subject: string;
  body: string;
};

export type IncidentPlaybook = {
  id: IncidentCategoryId;
  title: string;
  subtitle: string;
  steps: RecoveryStep[];
  disputes: DisputeTemplate[];
};

export const INCIDENT_PLAYBOOKS: IncidentPlaybook[] = [
  {
    id: "payment_sent",
    title: "I sent money or paid a scammer",
    subtitle: "Bank transfer, Zelle, Venmo, PayPal, or wire",
    steps: [
      {
        id: "stop",
        title: "Stop further payments",
        detail: "Do not send more money, even if they promise a refund or say fees are required to release funds.",
        urgent: true,
      },
      {
        id: "contact-bank",
        title: "Call your bank or payment app immediately",
        detail: "Ask for a fraud dispute or recall. Mention you were scammed — time matters for wires and P2P apps.",
        urgent: true,
      },
      {
        id: "document",
        title: "Save all evidence",
        detail: "Screenshots of messages, payment confirmations, phone numbers, emails, and profile names.",
      },
      {
        id: "report",
        title: "File reports",
        detail: "Report to your local police non-emergency line, IC3.gov (US), and the platform you used to pay.",
      },
      {
        id: "monitor",
        title: "Watch accounts for 30 days",
        detail: "Enable transaction alerts and review linked cards or accounts for follow-up charges.",
      },
    ],
    disputes: [
      {
        id: "bank-dispute",
        label: "Bank / wire dispute",
        subject: "Urgent fraud dispute — unauthorized transfer",
        body: "I am reporting a fraudulent transfer made on [DATE] for [AMOUNT]. I was deceived by a scammer and did not authorize this payment in good faith. Please open a fraud investigation and attempt recall/reversal. Reference: [CONFIRMATION OR TRACE NUMBER]. I can provide screenshots and communication logs.",
      },
      {
        id: "p2p-dispute",
        label: "Zelle / Venmo / PayPal",
        subject: "Scam payment — request for review",
        body: "On [DATE] I sent [AMOUNT] to [RECIPIENT] after being misled by a scam. The payment was induced by fraud, not a legitimate purchase. I request review under your fraud/scam policy. Attached: transaction ID [ID] and message screenshots.",
      },
    ],
  },
  {
    id: "gift_card_crypto",
    title: "I bought gift cards or sent crypto",
    subtitle: "Often non-reversible — act within minutes",
    steps: [
      {
        id: "stop-cards",
        title: "Stop sharing codes or seed phrases",
        detail: "Never read gift card numbers or wallet recovery phrases to anyone on a call or chat.",
        urgent: true,
      },
      {
        id: "retailer",
        title: "Contact the retailer or exchange",
        detail: "Some gift card issuers can freeze unused balances if you call quickly with proof of scam.",
        urgent: true,
      },
      {
        id: "crypto",
        title: "Document wallet addresses",
        detail: "Copy blockchain transaction hashes and destination addresses for law enforcement reports.",
      },
      {
        id: "report-crypto",
        title: "Report to IC3 and local police",
        detail: "Crypto transfers are hard to reverse; reporting helps patterns and may support other victims.",
      },
    ],
    disputes: [
      {
        id: "gift-card-retailer",
        label: "Gift card issuer",
        subject: "Fraudulent purchase — request balance freeze",
        body: "I was scammed into purchasing gift card(s) on [DATE] totaling [AMOUNT]. Card numbers were given to a fraudster before use. Please freeze any remaining balance and open a fraud review. Store/receipt: [LOCATION]. I have police report #[NUMBER] if needed.",
      },
    ],
  },
  {
    id: "credentials_shared",
    title: "I shared passwords or verification codes",
    subtitle: "Account takeover risk",
    steps: [
      {
        id: "change-passwords",
        title: "Change passwords from a clean device",
        detail: "Start with email, then banking, then any account that shares the same password.",
        urgent: true,
      },
      {
        id: "2fa",
        title: "Reset two-factor authentication",
        detail: "Remove unknown devices and backup codes. Re-enroll authenticator apps on a trusted phone.",
        urgent: true,
      },
      {
        id: "codes",
        title: "If you shared an OTP",
        detail: "Assume the attacker is in your account now. Log out all sessions and revoke app passwords.",
        urgent: true,
      },
      {
        id: "notify",
        title: "Notify financial institutions",
        detail: "Place a fraud alert if banking or card accounts may be linked.",
      },
    ],
    disputes: [
      {
        id: "account-recovery",
        label: "Account provider",
        subject: "Account compromised after phishing — need secured recovery",
        body: "My [SERVICE] account was accessed after I mistakenly shared a verification code on [DATE]. I have changed my password and need all active sessions revoked, 2FA reset, and a review of recent changes. Username/email: [ACCOUNT].",
      },
    ],
  },
  {
    id: "identity_docs",
    title: "I sent ID, SSN, or documents",
    subtitle: "Identity theft prevention",
    steps: [
      {
        id: "freeze-credit",
        title: "Freeze credit with all three bureaus",
        detail: "Equifax, Experian, and TransUnion — free freezes reduce new account fraud.",
        urgent: true,
      },
      {
        id: "identity-theft-gov",
        title: "File at IdentityTheft.gov (US)",
        detail: "Creates a recovery plan and official report you can share with creditors.",
      },
      {
        id: "irs",
        title: "If SSN was exposed",
        detail: "Consider an IRS Identity Protection PIN if you file US taxes.",
      },
      {
        id: "monitor-id",
        title: "Enable identity monitoring alerts",
        detail: "Watch for new credit inquiries, utility accounts, or medical bills in your name.",
      },
    ],
    disputes: [
      {
        id: "credit-fraud",
        label: "Credit bureau fraud alert",
        subject: "Request extended fraud alert — identity compromised",
        body: "I am requesting an extended fraud alert. My personal information was disclosed to a scammer on [DATE]. IdentityTheft.gov report: [REFERENCE]. Please confirm the alert is placed on my file.",
      },
    ],
  },
  {
    id: "remote_access",
    title: "Someone remote-controlled my device",
    subtitle: "Screen sharing or “support” software installed",
    steps: [
      {
        id: "disconnect",
        title: "Disconnect from the internet",
        detail: "Turn off Wi‑Fi and mobile data until remote tools are removed.",
        urgent: true,
      },
      {
        id: "uninstall",
        title: "Remove remote-access apps",
        detail: "Uninstall AnyDesk, TeamViewer, QuickSupport, or unknown “security” apps.",
        urgent: true,
      },
      {
        id: "scan",
        title: "Run a full malware scan",
        detail: "Use built-in Play Protect or trusted security software before banking again.",
      },
      {
        id: "assume-seen",
        title: "Assume passwords were observed",
        detail: "Change passwords on a different, clean device after cleanup.",
      },
    ],
    disputes: [
      {
        id: "bank-after-remote",
        label: "Bank after remote session",
        subject: "Possible account compromise following remote access scam",
        body: "On [DATE] I allowed remote access to my device during a scam call. I have disconnected remote tools and changed passwords. Please flag my accounts for monitoring and review any transactions after [TIME] on [DATE].",
      },
    ],
  },
  {
    id: "unauthorized_charge",
    title: "I see a charge I did not authorize",
    subtitle: "Card or subscription billing",
    steps: [
      {
        id: "card-lock",
        title: "Lock or replace the card",
        detail: "Use your bank app to freeze the card while disputing.",
        urgent: true,
      },
      {
        id: "dispute-charge",
        title: "Dispute with issuer within 60 days",
        detail: "Regulations often protect cardholders for unauthorized charges — document when you noticed it.",
        urgent: true,
      },
      {
        id: "cancel-sub",
        title: "Cancel recurring subscriptions",
        detail: "Check Play Store / App Store subscriptions if the charge is from an app install scam.",
      },
      {
        id: "merchant",
        title: "Contact merchant if identifiable",
        detail: "Some subscription scams hide behind generic billing names — search the descriptor online.",
      },
    ],
    disputes: [
      {
        id: "card-chargeback",
        label: "Card issuer dispute",
        subject: "Dispute unauthorized charge — [MERCHANT]",
        body: "I dispute charge [AMOUNT] on [DATE] from [MERCHANT/DESCRIPTOR]. I did not authorize this transaction. Please investigate and issue a provisional credit per cardholder protection rules. Last four digits: [XXXX].",
      },
    ],
  },
];

export function getIncidentPlaybook(id: IncidentCategoryId): IncidentPlaybook | undefined {
  return INCIDENT_PLAYBOOKS.find((p) => p.id === id);
}

/** Pick a playbook from scan text + reasons when user already lost money or shared secrets. */
export function suggestPlaybookFromScan(inputText: string, reasons: string[]): IncidentCategoryId | null {
  const blob = `${inputText} ${reasons.join(" ")}`.toLowerCase();
  if (/(gift card|steam card|google play card|itunes card)/.test(blob)) return "gift_card_crypto";
  if (/(bitcoin|crypto|wallet|seed phrase|usdt|ethereum)/.test(blob)) return "gift_card_crypto";
  if (/(remote|anydesk|teamviewer|screen share|control your)/.test(blob)) return "remote_access";
  if (/(password|verification code|otp|2fa|login code)/.test(blob)) return "credentials_shared";
  if (/(ssn|social security|driver.?s license|passport|id photo)/.test(blob)) return "identity_docs";
  if (/(unauthorized charge|charged my card|subscription i didn)/.test(blob)) return "unauthorized_charge";
  if (/(sent \$|wire|zelle|venmo|paid|transfer|bank account)/.test(blob)) return "payment_sent";
  return null;
}
