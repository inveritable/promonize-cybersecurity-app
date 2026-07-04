package com.promonize.mobile

import android.content.SharedPreferences

object PhoneShieldStorage {
  private const val KEY_BLOCKED = "blocked_numbers_v1"
  private const val RISK_PREFIX = "risk_v1_"

  fun riskKey(digits: String): String = RISK_PREFIX + digits

  fun normalizePhone(raw: String?): String? {
    if (raw.isNullOrBlank()) return null
    val digits = raw.filter { it.isDigit() }
    if (digits.length < 5) return null
    return digits.takeLast(15)
  }

  fun getBlocked(prefs: SharedPreferences): MutableSet<String> {
    val stored = prefs.getStringSet(KEY_BLOCKED, emptySet()) ?: emptySet()
    return HashSet(stored)
  }

  fun setBlocked(prefs: SharedPreferences, numbers: Set<String>) {
    prefs.edit().putStringSet(KEY_BLOCKED, HashSet(numbers)).apply()
  }

  fun addBlocked(prefs: SharedPreferences, normalized: String) {
    val next = getBlocked(prefs)
    next.add(normalized)
    setBlocked(prefs, next)
  }

  fun removeBlocked(prefs: SharedPreferences, normalized: String) {
    val next = getBlocked(prefs)
    next.remove(normalized)
    setBlocked(prefs, next)
  }

  fun clearBlocked(prefs: SharedPreferences) {
    prefs.edit().remove(KEY_BLOCKED).apply()
  }

  fun getCachedRisk(prefs: SharedPreferences, digits: String): Int =
    prefs.getInt(riskKey(digits), 0)

  fun cacheRiskMax(prefs: SharedPreferences, normalized: String, score: Int) {
    val next = maxOf(getCachedRisk(prefs, normalized), score.coerceIn(0, 100))
    prefs.edit().putInt(riskKey(normalized), next).apply()
  }

  fun isBlocked(prefs: SharedPreferences, incomingDigits: String): Boolean {
    val blocked = getBlocked(prefs)
    if (blocked.isEmpty()) return false
    for (b in blocked) {
      if (incomingDigits == b || incomingDigits.endsWith(b) || b.endsWith(incomingDigits)) return true
    }
    return false
  }
}
