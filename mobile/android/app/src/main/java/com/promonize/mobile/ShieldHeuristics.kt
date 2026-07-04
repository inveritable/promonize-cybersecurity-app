package com.promonize.mobile

/**
 * On-device risk scoring used by the AccessibilityService and NotificationListener
 * BEFORE any network call so we always have a fast (<100ms) verdict even when offline.
 *
 * Scores are 0..100. >= 70 is "dangerous" (block / hard prompt), >= 35 is
 * "suspicious" (soft warn), < 35 is "safe enough".
 */
object ShieldHeuristics {

  data class UrlVerdict(
    val riskScore: Int,
    val reasons: List<String>,
  )

  data class TextVerdict(
    val riskScore: Int,
    val reasons: List<String>,
  )

  private val URL_REGEX = Regex("""(https?://[^\s\"'<>]+|www\.[^\s\"'<>]+)""", RegexOption.IGNORE_CASE)
  private val IP_HOST_REGEX = Regex("""^\d{1,3}(\.\d{1,3}){3}$""")
  private val SHORTENERS = setOf(
    "bit.ly", "tinyurl.com", "t.co", "rb.gy", "cutt.ly", "rebrand.ly",
    "is.gd", "ow.ly", "buff.ly", "goo.gl", "shorturl.at",
  )
  private val SCAM_PATH_HINTS = listOf(
    "verify", "login", "reset", "wallet", "seed", "mnemonic", "urgent",
    "suspend", "gift", "crypto", "airdrop", "secure-update", "auth-confirm",
  )
  private val URGENCY_TERMS = listOf(
    "act now", "urgent", "immediately", "limited time", "expires", "last chance",
    "verify now", "final warning", "suspend", "account locked",
  )
  private val IMPERSONATION_TERMS = listOf(
    "bank", "delivery", "courier", "boss", "manager", "support",
    "government", "irs", "paypal", "microsoft", "apple", "amazon", "fedex", "ups",
  )
  private val SECRET_TERMS = listOf(
    "password", "passcode", "pin code", "otp", "verification code", "one-time code",
    "private key", "seed phrase", "recovery phrase", "mnemonic",
  )
  private val PAYMENT_SCAM_TERMS = listOf(
    "gift card", "itunes card", "google play card", "steam card", "prepaid card",
    "wire transfer", "western union", "moneygram", "bitcoin", "crypto wallet",
  )
  private val GOVT_SCAM_TERMS = listOf(
    "irs", "social security", "ssn", "medicare", "immigration", "deportation",
    "arrest warrant", "law enforcement",
  )
  private val REMOTE_ACCESS_TERMS = listOf(
    "anydesk", "teamviewer", "remote access", "screen share", "ultraviewer",
  )

  fun extractFirstUrl(text: String?): String? {
    if (text.isNullOrBlank()) return null
    val match = URL_REGEX.find(text) ?: return null
    return match.value
  }

  fun scoreUrl(rawUrl: String): UrlVerdict {
    val url = rawUrl.trim()
    if (url.isEmpty()) return UrlVerdict(0, emptyList())

    var score = 0
    val reasons = mutableListOf<String>()

    val withScheme = if (Regex("""^https?://""", RegexOption.IGNORE_CASE).containsMatchIn(url)) url else "https://$url"
    val host: String
    val protocol: String
    val pathAndQuery: String
    try {
      val parsed = java.net.URI(withScheme)
      host = (parsed.host ?: "").lowercase()
      protocol = (parsed.scheme ?: "").lowercase()
      pathAndQuery = ((parsed.rawPath ?: "") + (parsed.rawQuery?.let { "?$it" } ?: "")).lowercase()
    } catch (_: Exception) {
      return UrlVerdict(75, listOf("The link is malformed or unusual."))
    }

    if (host.isEmpty()) {
      return UrlVerdict(70, listOf("The link has no recognizable host."))
    }

    if (protocol != "https") {
      score += 12
      reasons.add("Link is not HTTPS.")
    }

    if (IP_HOST_REGEX.matches(host)) {
      score += 35
      reasons.add("Uses raw IP address instead of a domain.")
    }

    if (host.contains("xn--")) {
      score += 35
      reasons.add("Punycode domain often used for impersonation.")
    }

    if (SHORTENERS.any { host == it || host.endsWith(".$it") }) {
      score += 28
      reasons.add("URL shortener can hide the destination.")
    }

    if (SCAM_PATH_HINTS.any { pathAndQuery.contains(it) }) {
      score += 24
      reasons.add("URL contains scam/urgency keywords.")
    }

    if (host.split('.').size >= 5) {
      score += 10
      reasons.add("Unusually deep domain structure.")
    }

    return UrlVerdict(score.coerceIn(0, 100), reasons)
  }

  fun scoreText(content: String?): TextVerdict {
    if (content.isNullOrBlank()) return TextVerdict(0, emptyList())
    val lower = content.lowercase()
    var score = 0
    val reasons = mutableListOf<String>()

    val urgencyHits = URGENCY_TERMS.count { lower.contains(it) }
    val imperHits = IMPERSONATION_TERMS.count { lower.contains(it) }
    val secretHits = SECRET_TERMS.count { lower.contains(it) }
    val hasUrl = URL_REGEX.containsMatchIn(lower)

    if (urgencyHits >= 2) {
      score += 30
      reasons.add("Multiple urgency cues.")
    } else if (urgencyHits == 1) {
      score += 12
    }

    if (imperHits >= 1 && hasUrl) {
      score += 25
      reasons.add("Brand/authority mention combined with a link.")
    } else if (imperHits >= 1) {
      score += 20
      reasons.add("Possible impersonation of a brand or authority.")
    }

    if (PAYMENT_SCAM_TERMS.any { lower.contains(it) }) {
      score += 45
      reasons.add("Payment scam pattern (gift cards, wire, or crypto).")
    }

    if (GOVT_SCAM_TERMS.any { lower.contains(it) } && urgencyHits >= 1) {
      score += 40
      reasons.add("Government impersonation with pressure language.")
    }

    if (REMOTE_ACCESS_TERMS.any { lower.contains(it) }) {
      score += 40
      reasons.add("Remote-access request — common tech-support scam.")
    }

    if (secretHits >= 1) {
      score += 35
      reasons.add("Possible request for password/OTP/seed phrase.")
    }

    val urlInside = extractFirstUrl(content)
    if (urlInside != null) {
      val urlVerdict = scoreUrl(urlInside)
      score += (urlVerdict.riskScore * 0.5).toInt()
      reasons.addAll(urlVerdict.reasons.map { "Inside link: $it" })
    }

    return TextVerdict(score.coerceIn(0, 100), reasons)
  }

  /**
   * Scores an incoming call using cached prior activity (SMS scans, blocks) and
   * lightweight caller-ID heuristics when no history exists yet.
   */
  fun scoreIncomingCall(digits: String, cachedRisk: Int): TextVerdict {
    if (digits.isBlank()) return TextVerdict(0, emptyList())
    var score = cachedRisk
    val reasons = mutableListOf<String>()

    if (cachedRisk >= 35) {
      score = maxOf(cachedRisk, 70)
      reasons.add("Promonize previously flagged this number — blocking follow-up call.")
      return TextVerdict(score.coerceIn(0, 100), reasons)
    }

    if (digits.length >= 6 && digits.all { it == digits[0] }) {
      score += 40
      reasons.add("Caller ID uses a repeating-digit pattern common in spoofing.")
    }

    if (digits.startsWith("000") || digits.startsWith("111")) {
      score += 20
      reasons.add("Unusual caller ID prefix.")
    }

    // Toll-free / short codes are frequent scam impersonation vectors when unknown.
    if (digits.length == 10 && (
        digits.startsWith("800") || digits.startsWith("888") ||
          digits.startsWith("877") || digits.startsWith("866")
        )
    ) {
      score += 8
      reasons.add("Toll-free caller — verify identity before sharing info.")
    }

    return TextVerdict(score.coerceIn(0, 100), reasons)
  }

  fun severityLabel(score: Int): String = when {
    score >= 70 -> "dangerous"
    score >= 35 -> "suspicious"
    else -> "safe"
  }

  /**
   * Adapts a legacy [UrlVerdict] to a unified [RiskContract.Verdict] using the
   * provided [attribution] and [modelVersion]. Used by [LocalRiskModel] when
   * the on-device model is disabled and we need to fall back to plain
   * heuristics without losing the contract.
   */
  fun toVerdict(
    surface: RiskContract.Surface,
    score: UrlVerdict,
    attribution: RiskContract.Attribution,
    modelVersion: String,
    latencyMs: Long? = null,
    threshold: RiskContract.ThresholdPair? = null,
    payload: Map<String, Any?> = emptyMap(),
  ): RiskContract.Verdict {
    val signals = score.reasons.mapIndexed { idx, reason ->
      RiskContract.Signal("heuristic.url.$idx", reason)
    }
    return RiskContract.Verdict(
      surface = surface,
      riskScore = score.riskScore,
      attribution = attribution,
      modelVersion = modelVersion,
      signals = signals,
      summary = signals.firstOrNull()?.reason ?: "URL inspected by heuristic.",
      latencyMs = latencyMs,
      threshold = threshold,
      payload = payload,
    )
  }

  fun toVerdict(
    surface: RiskContract.Surface,
    score: TextVerdict,
    attribution: RiskContract.Attribution,
    modelVersion: String,
    latencyMs: Long? = null,
    threshold: RiskContract.ThresholdPair? = null,
    payload: Map<String, Any?> = emptyMap(),
  ): RiskContract.Verdict {
    val signals = score.reasons.mapIndexed { idx, reason ->
      RiskContract.Signal("heuristic.text.$idx", reason)
    }
    return RiskContract.Verdict(
      surface = surface,
      riskScore = score.riskScore,
      attribution = attribution,
      modelVersion = modelVersion,
      signals = signals,
      summary = signals.firstOrNull()?.reason ?: "Content inspected by heuristic.",
      latencyMs = latencyMs,
      threshold = threshold,
      payload = payload,
    )
  }
}
