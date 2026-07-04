/**
 * Confidence-oriented scam *tactics* labels (not fear-only).
 * Used to help users recognize why something *felt* legitimate.
 */

function dedupeById(items) {
  const seen = new Set();
  return items.filter((x) => {
    if (!x?.id || seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
}

export function detectPsychologyTactics(text, reasons = []) {
  const t = String(text || "").toLowerCase();
  const r = Array.isArray(reasons) ? reasons.join(" ").toLowerCase() : "";
  const joined = `${t} ${r}`;
  const out = [];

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

  if (/\b(click (here|this link)|tinyurl|bit\.ly|short link|login here|confirm (here|below))\b/.test(joined) || /https?:\/\//i.test(t)) {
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
