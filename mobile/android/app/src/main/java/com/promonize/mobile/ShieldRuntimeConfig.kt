package com.promonize.mobile

import android.content.Context
import android.content.SharedPreferences

/**
 * Persisted runtime configuration that native services consult when JS is not
 * running. The JS layer pushes its current effective values (API base URL,
 * model rollout flags, thresholds, etc.) so the [ShieldSyncWorker] and the
 * native scoring pipelines can keep working independently.
 */
object ShieldRuntimeConfig {
  private const val PREFS = "promonize_shield_runtime_v1"

  private const val KEY_API_BASE_URL = "api_base_url"
  private const val KEY_AUTH_TOKEN = "auth_token"
  private const val KEY_THRESHOLD_OFFSET = "threshold_offset"
  private const val KEY_LOCAL_MODEL_ENABLED = "local_model_enabled"
  private const val KEY_CLOUD_ESCALATION_ENABLED = "cloud_escalation_enabled"
  private const val KEY_FALLBACK_TO_HEURISTIC = "fallback_to_heuristic"
  private const val KEY_MODEL_VERSION_OVERRIDE = "model_version_override"

  data class Snapshot(
    val apiBaseUrl: String?,
    val authToken: String?,
    val thresholdOffset: Int,
    val localModelEnabled: Boolean,
    val cloudEscalationEnabled: Boolean,
    val fallbackToHeuristic: Boolean,
    val modelVersionOverride: String?,
  )

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun snapshot(context: Context): Snapshot {
    val p = prefs(context)
    return Snapshot(
      apiBaseUrl = p.getString(KEY_API_BASE_URL, null)?.takeIf { it.isNotBlank() },
      authToken = p.getString(KEY_AUTH_TOKEN, null)?.takeIf { it.isNotBlank() },
      thresholdOffset = p.getInt(KEY_THRESHOLD_OFFSET, 0).coerceIn(-10, 10),
      localModelEnabled = p.getBoolean(KEY_LOCAL_MODEL_ENABLED, true),
      cloudEscalationEnabled = p.getBoolean(KEY_CLOUD_ESCALATION_ENABLED, true),
      fallbackToHeuristic = p.getBoolean(KEY_FALLBACK_TO_HEURISTIC, false),
      modelVersionOverride = p.getString(KEY_MODEL_VERSION_OVERRIDE, null)?.takeIf { it.isNotBlank() },
    )
  }

  fun setApiBaseUrl(context: Context, value: String?) {
    prefs(context).edit().putString(KEY_API_BASE_URL, value).apply()
  }

  fun setAuthToken(context: Context, value: String?) {
    prefs(context).edit().putString(KEY_AUTH_TOKEN, value).apply()
  }

  fun setThresholdOffset(context: Context, value: Int) {
    prefs(context).edit().putInt(KEY_THRESHOLD_OFFSET, value.coerceIn(-10, 10)).apply()
  }

  fun setLocalModelEnabled(context: Context, value: Boolean) {
    prefs(context).edit().putBoolean(KEY_LOCAL_MODEL_ENABLED, value).apply()
  }

  fun setCloudEscalationEnabled(context: Context, value: Boolean) {
    prefs(context).edit().putBoolean(KEY_CLOUD_ESCALATION_ENABLED, value).apply()
  }

  fun setFallbackToHeuristic(context: Context, value: Boolean) {
    prefs(context).edit().putBoolean(KEY_FALLBACK_TO_HEURISTIC, value).apply()
  }

  fun setModelVersionOverride(context: Context, value: String?) {
    prefs(context).edit().putString(KEY_MODEL_VERSION_OVERRIDE, value).apply()
  }

  fun thresholdsFor(context: Context, surface: RiskContract.Surface): RiskContract.ThresholdPair {
    val offset = snapshot(context).thresholdOffset
    val base = RiskContract.DEFAULT_THRESHOLDS[surface] ?: RiskContract.ThresholdPair(35, 70)
    return RiskContract.ThresholdPair(
      warn = (base.warn + offset).coerceIn(0, 100),
      block = (base.block + offset).coerceIn(0, 100),
    )
  }
}
