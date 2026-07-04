package com.promonize.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Native pre-action SMS pipeline. Runs even when the React Native runtime is
 * not alive: scores the body with [LocalRiskModel] (or heuristic fallback),
 * persists a unified verdict, and shows a local notification for high-risk
 * messages without waiting for the JS side.
 */
class ShieldSmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (Telephony.Sms.Intents.SMS_RECEIVED_ACTION != intent.action) return
    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    if (messages.isEmpty()) return
    val fullBody = messages.joinToString(separator = "") { it.messageBody ?: "" }
    val address = messages.firstOrNull()?.originatingAddress ?: ""

    // Best-effort raw event so JS can run server-side scan when available.
    ShieldEventBridge.emitSms(context, address, fullBody)

    val verdict = try {
      LocalRiskModel.scoreText(
        context,
        fullBody,
        RiskContract.Surface.SMS,
        payload = mapOf("from" to address, "preview" to fullBody.take(200)),
      )
    } catch (_: Exception) {
      ShieldRuntimeConfig.setFallbackToHeuristic(context, true)
      val score = ShieldHeuristics.scoreText(fullBody)
      ShieldHeuristics.toVerdict(
        surface = RiskContract.Surface.SMS,
        score = score,
        attribution = RiskContract.Attribution.OFFLINE_FALLBACK,
        modelVersion = "heuristic-1.0.0",
        threshold = ShieldRuntimeConfig.thresholdsFor(context, RiskContract.Surface.SMS),
        payload = mapOf("from" to address, "preview" to fullBody.take(200)),
      )
    }
    ShieldEventBridge.emitVerdict(context, verdict)

    val prefs = context.getSharedPreferences(PhoneShieldModule.PREFS_NAME, Context.MODE_PRIVATE)
    PhoneShieldStorage.normalizePhone(address)?.let { normalized ->
      PhoneShieldStorage.cacheRiskMax(prefs, normalized, verdict.riskScore)
      if (verdict.decision == RiskContract.Decision.BLOCK) {
        PhoneShieldStorage.addBlocked(prefs, normalized)
      }
    }

    val shouldAlert = verdict.decision != RiskContract.Decision.ALLOW ||
      SmsHeuristics.looksSuspicious(fullBody)
    if (shouldAlert) {
      ShieldNotifications.showSuspiciousSms(context, address)
    }
  }
}
