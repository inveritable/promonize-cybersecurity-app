package com.promonize.mobile

object SmsHeuristics {
  private val strongKeywords = listOf(
    "verify your account",
    "suspended",
    "wire transfer",
    "gift card",
    "bitcoin",
    "crypto wallet",
    "irs",
    "social security",
    "click here now",
    "urgent:",
    "confirm your",
    "bank alert",
    "login attempt",
    "won a prize",
    "act now"
  )

  private val weakKeywords = listOf(
    "your package",
    "delivery",
    "security alert",
    "account notice",
    "update required",
    "limited time"
  )

  fun looksSuspicious(body: String): Boolean {
    val lower = body.lowercase()
    val strongHits = strongKeywords.count { lower.contains(it) }
    val weakHits = weakKeywords.count { lower.contains(it) }
    val hasLink = Regex("""https?://|www\.""").containsMatchIn(lower)
    val hasUrgency = Regex("""\b(now|immediately|today|final warning|last chance)\b""").containsMatchIn(lower)

    // Tune for lower false positives: one weak phrase alone is not enough.
    return strongHits >= 1 || (weakHits >= 2 && hasLink) || (weakHits >= 1 && hasLink && hasUrgency)
  }
}
