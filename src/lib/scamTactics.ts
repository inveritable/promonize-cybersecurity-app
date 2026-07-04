/**
 * Psychology-oriented tactic labels (confidence framing).
 * Keep heuristics aligned with `backend/services/psychologyTactics.js` when possible.
 */
export type ScamTactic = {
  id: string;
  label: string;
  hint: string;
};

function dedupeById(items: ScamTactic[]): ScamTactic[] {
  const seen = new Set<string>();
  return items.filter((x) => {
    if (!x.id || seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
}

export function parseTacticsFromPayload(tactics: unknown): ScamTactic[] {
  if (!Array.isArray(tactics)) return [];
  return tactics
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    .map((x) => ({
      id: String(x.id ?? "unknown"),
      label: String(x.label ?? "Pattern"),
      hint: String(x.hint ?? ""),
    }))
    .filter((t) => t.id && t.label);
}

export function inferScamTactics(inputText: string, reasons: string[]): ScamTactic[] {
  const t = (inputText || "").toLowerCase();
  const joined = `${t}\n${reasons.join(" ").toLowerCase()}`;
  const out: ScamTactic[] = [];

  if (
    /\b(act now|urgent|immediately|right away|within \d+ (minute|hour|day)|today only|last chance|expires?|deadline|don't delay|time sensitive)\b/.test(
      joined,
    ) ||
    /\b\d{1,2}\s*(am|pm)\b/.test(joined)
  ) {
    out.push({
      id: "urgency",
      label: "Urgency pressure",
      hint: "Rushing you makes it harder to think clearly — a common manipulation pattern.",
    });
  }

  if (
    /\b(irs|social security|bank|fedex|ups|amazon|paypal|microsoft|apple|google|netflix|verify your account|account (suspended|locked)|unusual activity)\b/.test(
      joined,
    )
  ) {
    out.push({
      id: "authority",
      label: "Authority mimicry",
      hint: "Trusted names lower your guard. Real orgs rarely demand secrets out of the blue.",
    });
  }

  if (/\b(gift card|wire transfer|western union|bitcoin|crypto|venmo (only|me)|cash app only|send money)\b/.test(joined)) {
    out.push({
      id: "payment_pivot",
      label: "Unusual payment",
      hint: "Scams often steer you toward hard-to-reverse payment rails.",
    });
  }

  if (/\b(click (here|this link)|tinyurl|bit\.ly|short link|login here|confirm (here|below))\b/.test(joined) || /https?:\/\//i.test(inputText)) {
    out.push({
      id: "link_trap",
      label: "Link dependence",
      hint: "The story may sound fine — the risk is often what happens after you tap.",
    });
  }

  if (/\b(congratulations|you('ve| have) won|prize|lottery|free money|refund ready)\b/.test(joined)) {
    out.push({
      id: "reward_bait",
      label: "Too-good reward",
      hint: "Unexpected wins are a classic hook — verify through an official channel you open yourself.",
    });
  }

  return dedupeById(out);
}
