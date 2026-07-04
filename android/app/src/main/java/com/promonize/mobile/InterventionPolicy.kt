package com.promonize.mobile

import android.content.Context
import android.content.SharedPreferences

/**
 * Stores intervention de-duplication, allowlist, and recent decision memory so we
 * don't repeatedly prompt the user for the same payload.
 */
object InterventionPolicy {
  private const val PREFS = "promonize_intervention_v1"
  private const val KEY_LAST_PROMPT_PREFIX = "last_prompt_"
  private const val KEY_LAST_DECISION_PREFIX = "last_decision_"
  private const val KEY_ALLOWLIST = "allowlisted_keys"
  private const val SUPPRESS_WINDOW_MS = 60_000L
  private const val PROCEED_TRUST_WINDOW_MS = 24L * 60L * 60L * 1000L

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun shouldShowOverlayFor(context: Context, payloadKey: String): Boolean {
    if (payloadKey.isBlank()) return true
    val p = prefs(context)
    if (isAllowlisted(p, payloadKey)) return false
    val now = System.currentTimeMillis()
    val lastPrompt = p.getLong(KEY_LAST_PROMPT_PREFIX + payloadKey, 0L)
    if (now - lastPrompt < SUPPRESS_WINDOW_MS) return false
    val lastDecision = p.getString(KEY_LAST_DECISION_PREFIX + payloadKey, null)
    if (lastDecision == "proceed") {
      val proceededAt = p.getLong(KEY_LAST_DECISION_PREFIX + payloadKey + "_at", 0L)
      if (now - proceededAt < PROCEED_TRUST_WINDOW_MS) return false
    }
    p.edit().putLong(KEY_LAST_PROMPT_PREFIX + payloadKey, now).apply()
    return true
  }

  fun recordOutcome(context: Context, payloadKey: String, decision: String) {
    if (payloadKey.isBlank()) return
    val p = prefs(context)
    p.edit()
      .putString(KEY_LAST_DECISION_PREFIX + payloadKey, decision)
      .putLong(KEY_LAST_DECISION_PREFIX + payloadKey + "_at", System.currentTimeMillis())
      .apply()
  }

  fun isAllowlisted(p: SharedPreferences, key: String): Boolean {
    val set = p.getStringSet(KEY_ALLOWLIST, emptySet()) ?: return false
    return set.contains(key)
  }

  fun addToAllowlist(context: Context, key: String) {
    if (key.isBlank()) return
    val p = prefs(context)
    val set = HashSet(p.getStringSet(KEY_ALLOWLIST, emptySet()) ?: emptySet())
    set.add(key)
    p.edit().putStringSet(KEY_ALLOWLIST, set).apply()
  }

  fun removeFromAllowlist(context: Context, key: String) {
    val p = prefs(context)
    val set = HashSet(p.getStringSet(KEY_ALLOWLIST, emptySet()) ?: emptySet())
    set.remove(key)
    p.edit().putStringSet(KEY_ALLOWLIST, set).apply()
  }

  fun allowlistSnapshot(context: Context): Set<String> {
    return prefs(context).getStringSet(KEY_ALLOWLIST, emptySet()) ?: emptySet()
  }
}
