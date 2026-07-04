package com.promonize.mobile

import android.content.Context
import java.net.URI
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

/**
 * Lightweight on-device "local model" risk scorer used as the second tier
 * BETWEEN pure heuristics and cloud escalation.
 *
 * Implementation note: this is a calibrated logistic-regression-shaped
 * feature scorer (no model file shipped). It is deliberately deterministic,
 * fast (~1ms), and produces a `[RiskContract.Verdict]` with attribution
 * `LOCAL_MODEL` so we can measure how often we beat plain heuristics in
 * production without depending on a backend.
 *
 * The weight set is hand-tuned to weigh combinations (impersonation + url +
 * urgency) higher than any single signal — i.e. it adds non-linearity that
 * the existing regex-only heuristic cannot express.
 *
 * If [ShieldRuntimeConfig.snapshot.localModelEnabled] is false, callers should
 * use [ShieldHeuristics] directly.
 */
object LocalRiskModel {

  const val MODEL_VERSION = "lrm-1.0.0"

  // -------- URL feature weights (logistic-shaped) --------
  private const val W_BIAS_URL = -2.6
  private const val W_NOT_HTTPS = 0.6
  private const val W_IP_HOST = 2.4
  private const val W_PUNYCODE = 2.2
  private const val W_SHORTENER = 1.6
  private const val W_SCAM_PATH = 1.4
  private const val W_DEEP_DOMAIN = 0.7
  private const val W_LONG_PATH = 0.5
  private const val W_BRAND_LOOKALIKE = 1.9
  private const val W_HOMOGLYPH_RATIO = 1.5
  private const val W_SUSPICIOUS_TLD = 1.0

  // -------- Text feature weights --------
  private const val W_BIAS_TEXT = -2.4
  private const val W_URGENCY_2P = 1.7
  private const val W_URGENCY_1P = 0.7
  private const val W_IMPER_AND_URL = 1.6
  private const val W_SECRET_REQUEST = 2.4
  private const val W_LINK_PRESENT = 0.4
  private const val W_PHONE_REQUEST = 0.8
  private const val W_MONEY_TERMS = 0.9
  private const val W_THREAT_TERMS = 1.4
  private const val W_GIFT_PRIZE = 1.1

  private val SHORTENERS = setOf(
    "bit.ly", "tinyurl.com", "t.co", "rb.gy", "cutt.ly", "rebrand.ly",
    "is.gd", "ow.ly", "buff.ly", "goo.gl", "shorturl.at", "lnk.to",
  )
  private val SCAM_PATH_HINTS = listOf(
    "verify", "login", "reset", "wallet", "seed", "mnemonic", "urgent",
    "suspend", "gift", "crypto", "airdrop", "secure-update", "auth-confirm",
    "confirm-identity", "unlock", "release", "claim",
  )
  private val SUSPICIOUS_TLDS = setOf(
    "zip", "mov", "click", "country", "kim", "work", "loan", "men", "gq", "tk",
    "ml", "cf", "top",
  )
  private val BRANDS = listOf(
    "paypal", "apple", "microsoft", "amazon", "google", "facebook", "instagram",
    "binance", "coinbase", "metamask", "trezor", "ledger", "bankofamerica",
    "wellsfargo", "chase", "venmo", "zelle", "fedex", "ups", "dhl", "usps",
    "irs", "hmrc", "ato",
  )
  private val URGENCY_TERMS = listOf(
    "act now", "urgent", "immediately", "limited time", "expires", "last chance",
    "verify now", "final warning", "suspend", "account locked", "right away",
  )
  private val IMPERSONATION_TERMS = listOf(
    "bank", "delivery", "courier", "boss", "manager", "support",
    "government", "irs", "paypal", "microsoft", "apple", "amazon", "fedex", "ups",
    "binance", "coinbase",
  )
  private val SECRET_TERMS = listOf(
    "password", "passcode", "pin code", "otp", "verification code", "one-time code",
    "private key", "seed phrase", "recovery phrase", "mnemonic", "backup phrase",
    "2fa code", "auth code",
  )
  private val MONEY_TERMS = listOf(
    "wire transfer", "western union", "bitcoin", "btc", "usdt", "crypto",
    "gift card", "itunes", "google play", "amazon card",
  )
  private val THREAT_TERMS = listOf(
    "arrest", "lawsuit", "legal action", "fine", "penalty", "court", "police",
    "deport", "blocked", "frozen", "we will close",
  )
  private val PHONE_REQUEST = listOf(
    "call us", "call back", "ring back", "phone us", "tap to call",
  )
  private val GIFT_TERMS = listOf(
    "you have won", "congratulations you won", "claim your prize", "lottery",
    "free iphone", "free gift",
  )

  data class UrlFeatures(
    val notHttps: Int,
    val ipHost: Int,
    val punycode: Int,
    val shortener: Int,
    val scamPath: Int,
    val deepDomain: Int,
    val longPath: Int,
    val brandLookalike: Int,
    val homoglyphRatio: Double,
    val suspiciousTld: Int,
  )

  data class TextFeatures(
    val urgency2p: Int,
    val urgency1p: Int,
    val imperAndUrl: Int,
    val secretRequest: Int,
    val linkPresent: Int,
    val phoneRequest: Int,
    val moneyTerms: Int,
    val threatTerms: Int,
    val giftPrize: Int,
  )

  fun isEnabled(context: Context): Boolean {
    return ShieldRuntimeConfig.snapshot(context).localModelEnabled
  }

  fun scoreUrl(context: Context, rawUrl: String, surface: RiskContract.Surface = RiskContract.Surface.URL_OPEN): RiskContract.Verdict {
    val started = System.currentTimeMillis()
    if (!isEnabled(context)) {
      return ShieldHeuristics.toVerdict(
        surface = surface,
        score = ShieldHeuristics.scoreUrl(rawUrl),
        attribution = RiskContract.Attribution.HEURISTIC_ONLY,
        modelVersion = "heuristic-1.0.0",
        latencyMs = System.currentTimeMillis() - started,
        threshold = ShieldRuntimeConfig.thresholdsFor(context, surface),
        payload = mapOf("url" to rawUrl),
      )
    }
    val features = extractUrlFeatures(rawUrl)
    val logit = W_BIAS_URL +
      W_NOT_HTTPS * features.notHttps +
      W_IP_HOST * features.ipHost +
      W_PUNYCODE * features.punycode +
      W_SHORTENER * features.shortener +
      W_SCAM_PATH * features.scamPath +
      W_DEEP_DOMAIN * features.deepDomain +
      W_LONG_PATH * features.longPath +
      W_BRAND_LOOKALIKE * features.brandLookalike +
      W_HOMOGLYPH_RATIO * features.homoglyphRatio +
      W_SUSPICIOUS_TLD * features.suspiciousTld
    val prob = sigmoid(logit)
    val score = (prob * 100).toInt().coerceIn(0, 100)
    val signals = explainUrl(features)
    val confidence = featureCoverageConfidence(signals.size, MIN_URL_SIGNALS_FOR_CONFIDENT)
    val threshold = ShieldRuntimeConfig.thresholdsFor(context, surface)
    return RiskContract.Verdict(
      surface = surface,
      riskScore = score,
      attribution = RiskContract.Attribution.LOCAL_MODEL,
      modelVersion = ShieldRuntimeConfig.snapshot(context).modelVersionOverride ?: MODEL_VERSION,
      signals = signals,
      summary = signals.firstOrNull()?.reason ?: "URL inspected by on-device model.",
      explanation = explanationFor(score),
      action = actionFor(score),
      confidence = confidence,
      latencyMs = System.currentTimeMillis() - started,
      threshold = threshold,
      payload = mapOf("url" to rawUrl),
    )
  }

  fun scoreText(
    context: Context,
    text: String?,
    surface: RiskContract.Surface,
    payload: Map<String, Any?> = emptyMap(),
  ): RiskContract.Verdict {
    val started = System.currentTimeMillis()
    if (text.isNullOrBlank()) {
      return RiskContract.Verdict(
        surface = surface,
        riskScore = 0,
        attribution = RiskContract.Attribution.HEURISTIC_ONLY,
        modelVersion = "heuristic-1.0.0",
        signals = emptyList(),
        summary = "Empty content.",
        threshold = ShieldRuntimeConfig.thresholdsFor(context, surface),
        payload = payload,
        latencyMs = System.currentTimeMillis() - started,
      )
    }
    if (!isEnabled(context)) {
      return ShieldHeuristics.toVerdict(
        surface = surface,
        score = ShieldHeuristics.scoreText(text),
        attribution = RiskContract.Attribution.HEURISTIC_ONLY,
        modelVersion = "heuristic-1.0.0",
        latencyMs = System.currentTimeMillis() - started,
        threshold = ShieldRuntimeConfig.thresholdsFor(context, surface),
        payload = payload,
      )
    }
    val tFeat = extractTextFeatures(text)
    val embeddedUrl = ShieldHeuristics.extractFirstUrl(text)
    val urlBoost: Double = if (embeddedUrl != null) {
      // Re-use the local URL model recursively but capped at 0.6 contribution.
      val nested = scoreUrl(context, embeddedUrl, surface)
      0.6 * (nested.riskScore / 100.0)
    } else 0.0

    val logit = W_BIAS_TEXT +
      W_URGENCY_2P * tFeat.urgency2p +
      W_URGENCY_1P * tFeat.urgency1p +
      W_IMPER_AND_URL * tFeat.imperAndUrl +
      W_SECRET_REQUEST * tFeat.secretRequest +
      W_LINK_PRESENT * tFeat.linkPresent +
      W_PHONE_REQUEST * tFeat.phoneRequest +
      W_MONEY_TERMS * tFeat.moneyTerms +
      W_THREAT_TERMS * tFeat.threatTerms +
      W_GIFT_PRIZE * tFeat.giftPrize

    val prob = sigmoid(logit) + urlBoost
    val score = (min(1.0, max(0.0, prob)) * 100).toInt().coerceIn(0, 100)
    val signals = explainText(tFeat, embeddedUrl)
    val confidence = featureCoverageConfidence(signals.size, MIN_TEXT_SIGNALS_FOR_CONFIDENT)
    val threshold = ShieldRuntimeConfig.thresholdsFor(context, surface)
    return RiskContract.Verdict(
      surface = surface,
      riskScore = score,
      attribution = RiskContract.Attribution.LOCAL_MODEL,
      modelVersion = ShieldRuntimeConfig.snapshot(context).modelVersionOverride ?: MODEL_VERSION,
      signals = signals,
      summary = signals.firstOrNull()?.reason ?: "Content inspected by on-device model.",
      explanation = explanationFor(score),
      action = actionFor(score),
      confidence = confidence,
      latencyMs = System.currentTimeMillis() - started,
      threshold = threshold,
      payload = payload + (if (embeddedUrl != null) mapOf("url" to embeddedUrl) else emptyMap()),
    )
  }

  // ------------- Feature extractors -------------

  private fun extractUrlFeatures(rawUrl: String): UrlFeatures {
    val url = rawUrl.trim()
    if (url.isEmpty()) {
      return UrlFeatures(0, 0, 0, 0, 0, 0, 0, 0, 0.0, 0)
    }
    val withScheme = if (Regex("""^https?://""", RegexOption.IGNORE_CASE).containsMatchIn(url)) url
    else "https://$url"
    val host: String
    val protocol: String
    val pathAndQuery: String
    val tld: String
    try {
      val parsed = URI(withScheme)
      host = (parsed.host ?: "").lowercase()
      protocol = (parsed.scheme ?: "").lowercase()
      pathAndQuery = ((parsed.rawPath ?: "") + (parsed.rawQuery?.let { "?$it" } ?: "")).lowercase()
      tld = host.substringAfterLast('.', "")
    } catch (_: Exception) {
      // Treat malformed as "everything risky".
      return UrlFeatures(1, 0, 0, 0, 1, 0, 1, 0, 0.0, 0)
    }
    val notHttps = if (protocol != "https") 1 else 0
    val ipHost = if (Regex("""^\d{1,3}(\.\d{1,3}){3}$""").matches(host)) 1 else 0
    val punycode = if (host.contains("xn--")) 1 else 0
    val shortener = if (SHORTENERS.any { host == it || host.endsWith(".$it") }) 1 else 0
    val scamPath = if (SCAM_PATH_HINTS.any { pathAndQuery.contains(it) }) 1 else 0
    val deepDomain = if (host.split('.').size >= 5) 1 else 0
    val longPath = if (pathAndQuery.length >= 60) 1 else 0
    val brandLookalike = if (BRANDS.any { brand -> host.contains(brand) && !isOfficialBrandHost(host, brand) }) 1 else 0
    val homoglyphRatio = computeHomoglyphRatio(host)
    val suspiciousTld = if (tld.isNotEmpty() && SUSPICIOUS_TLDS.contains(tld)) 1 else 0
    return UrlFeatures(
      notHttps = notHttps,
      ipHost = ipHost,
      punycode = punycode,
      shortener = shortener,
      scamPath = scamPath,
      deepDomain = deepDomain,
      longPath = longPath,
      brandLookalike = brandLookalike,
      homoglyphRatio = homoglyphRatio,
      suspiciousTld = suspiciousTld,
    )
  }

  private fun extractTextFeatures(content: String): TextFeatures {
    val lower = content.lowercase()
    val urgencyHits = URGENCY_TERMS.count { lower.contains(it) }
    val secretHits = SECRET_TERMS.count { lower.contains(it) }
    val moneyHits = if (MONEY_TERMS.any { lower.contains(it) }) 1 else 0
    val threatHits = if (THREAT_TERMS.any { lower.contains(it) }) 1 else 0
    val phoneHits = if (PHONE_REQUEST.any { lower.contains(it) }) 1 else 0
    val giftHits = if (GIFT_TERMS.any { lower.contains(it) }) 1 else 0
    val hasUrl = ShieldHeuristics.extractFirstUrl(content) != null
    val imperAndUrl = if (IMPERSONATION_TERMS.any { lower.contains(it) } && hasUrl) 1 else 0
    return TextFeatures(
      urgency2p = if (urgencyHits >= 2) 1 else 0,
      urgency1p = if (urgencyHits == 1) 1 else 0,
      imperAndUrl = imperAndUrl,
      secretRequest = if (secretHits >= 1) 1 else 0,
      linkPresent = if (hasUrl) 1 else 0,
      phoneRequest = phoneHits,
      moneyTerms = moneyHits,
      threatTerms = threatHits,
      giftPrize = giftHits,
    )
  }

  private fun explainUrl(f: UrlFeatures): List<RiskContract.Signal> {
    val out = mutableListOf<RiskContract.Signal>()
    if (f.brandLookalike == 1) out.add(RiskContract.Signal("url.brand_lookalike", "Looks like a known brand domain but isn't the official one.", 0.9))
    if (f.punycode == 1) out.add(RiskContract.Signal("url.punycode", "Domain uses punycode often abused for impersonation.", 0.8))
    if (f.ipHost == 1) out.add(RiskContract.Signal("url.ip_host", "Uses raw IP address instead of a domain.", 0.8))
    if (f.shortener == 1) out.add(RiskContract.Signal("url.shortener", "URL shortener can hide the real destination.", 0.6))
    if (f.suspiciousTld == 1) out.add(RiskContract.Signal("url.suspicious_tld", "Top-level domain is often abused for scams.", 0.5))
    if (f.scamPath == 1) out.add(RiskContract.Signal("url.scam_keywords", "URL contains scam/urgency keywords.", 0.5))
    if (f.notHttps == 1) out.add(RiskContract.Signal("url.not_https", "Link is not HTTPS.", 0.3))
    if (f.deepDomain == 1) out.add(RiskContract.Signal("url.deep_domain", "Unusually deep domain structure.", 0.3))
    if (f.homoglyphRatio > 0.05) out.add(RiskContract.Signal("url.homoglyph", "Domain mixes look-alike characters.", 0.5))
    return out
  }

  private fun explainText(f: TextFeatures, embeddedUrl: String?): List<RiskContract.Signal> {
    val out = mutableListOf<RiskContract.Signal>()
    if (f.secretRequest == 1) out.add(RiskContract.Signal("text.secret_request", "Asks for password/OTP/seed phrase.", 0.9))
    if (f.threatTerms == 1) out.add(RiskContract.Signal("text.threat", "Threatening language (lawsuit, arrest, frozen account).", 0.8))
    if (f.imperAndUrl == 1) out.add(RiskContract.Signal("text.impersonation_link", "Mentions a brand/authority and includes a link.", 0.7))
    if (f.giftPrize == 1) out.add(RiskContract.Signal("text.gift_prize", "Promises a gift, prize, or lottery win.", 0.7))
    if (f.moneyTerms == 1) out.add(RiskContract.Signal("text.money", "Asks for crypto, gift cards, or wire transfer.", 0.7))
    if (f.urgency2p == 1) out.add(RiskContract.Signal("text.urgency_high", "Multiple urgency cues.", 0.6))
    else if (f.urgency1p == 1) out.add(RiskContract.Signal("text.urgency_low", "Mild urgency cue.", 0.3))
    if (f.phoneRequest == 1) out.add(RiskContract.Signal("text.callback", "Asks you to call a number back.", 0.4))
    if (f.linkPresent == 1) out.add(RiskContract.Signal("text.has_link", "Contains a link.", 0.2))
    if (embeddedUrl != null) out.add(RiskContract.Signal("text.embedded_url", "Embedded link inspected separately.", 0.3))
    return out
  }

  private fun isOfficialBrandHost(host: String, brand: String): Boolean {
    // Conservative whitelist: brand at exact second-level (`brand.com`, `brand.co.uk`, etc.).
    val parts = host.split('.')
    if (parts.size < 2) return false
    val sld = parts[parts.size - 2]
    return sld == brand
  }

  private fun computeHomoglyphRatio(host: String): Double {
    if (host.isEmpty()) return 0.0
    val confusables = setOf('0', '1', 'l', 'i', 'I', 'O', 'o')
    var count = 0
    for (ch in host) {
      if (confusables.contains(ch)) count++
    }
    // Bigram check for "rn" → "m" lookalike.
    if (host.contains("rn")) {
      count += 1
    }
    return count.toDouble() / host.length
  }

  private fun sigmoid(x: Double): Double = 1.0 / (1.0 + exp(-x))

  private const val MIN_URL_SIGNALS_FOR_CONFIDENT = 2
  private const val MIN_TEXT_SIGNALS_FOR_CONFIDENT = 2

  private fun featureCoverageConfidence(signalCount: Int, target: Int): Double {
    if (target <= 0) return 0.6
    val ratio = signalCount.toDouble() / target
    return min(0.9, max(0.45, 0.45 + 0.3 * ratio))
  }

  private fun explanationFor(score: Int): String = when {
    score >= 70 -> "Multiple risk signals detected by on-device model."
    score >= 35 -> "Some risk signals — verify before acting."
    else -> "No major local risk signals detected."
  }

  private fun actionFor(score: Int): String = when {
    score >= 70 -> "Do not proceed unless you have verified the sender."
    score >= 35 -> "Proceed only if you trust the source."
    else -> "Proceed normally."
  }
}
