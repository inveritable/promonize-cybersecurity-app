package com.promonize.mobile

import android.content.Context
import android.telecom.CallScreeningService.CallResponse

/**
 * Unified incoming-call decision pipeline: cached SMS risk, on-device heuristics,
 * optional cloud reputation + AI scan, durable verdict emission, and block/warn.
 */
object ShieldCallAnalyzer {

  data class Result(
    val verdict: RiskContract.Verdict,
    val reject: Boolean,
  )

  fun analyze(context: Context, rawNumber: String, digits: String): Result {
    val prefs = context.getSharedPreferences(PhoneShieldModule.PREFS_NAME, Context.MODE_PRIVATE)
    val threshold = ShieldRuntimeConfig.thresholdsFor(context, RiskContract.Surface.CALL)
    val started = System.currentTimeMillis()

    if (digits.isNotEmpty() && PhoneShieldStorage.isBlocked(prefs, digits)) {
      val verdict = blockedVerdict(digits, rawNumber, started, threshold)
      emit(context, verdict, rawNumber, digits)
      return Result(verdict, reject = true)
    }

    var score = if (digits.isNotEmpty()) PhoneShieldStorage.getCachedRisk(prefs, digits) else 0
    var attribution = if (score > 0) RiskContract.Attribution.CACHE else RiskContract.Attribution.HEURISTIC_ONLY
    val signals = mutableListOf<RiskContract.Signal>()
    var summary = "Incoming call screened."

    val heuristic = ShieldHeuristics.scoreIncomingCall(digits, score)
    if (heuristic.riskScore > score) {
      score = heuristic.riskScore
      attribution = RiskContract.Attribution.HEURISTIC_ONLY
      heuristic.reasons.forEachIndexed { idx, reason ->
        signals.add(RiskContract.Signal("call.heuristic.$idx", reason))
      }
      summary = heuristic.reasons.firstOrNull() ?: summary
    }

    if (digits.isNotEmpty()) {
      val cloud = ShieldCallApiClient.bestCloudScore(context, rawNumber.ifBlank { digits })
      if (cloud != null && cloud.riskScore > score) {
        score = cloud.riskScore
        attribution = cloud.attribution
        summary = cloud.summary ?: summary
        signals.add(RiskContract.Signal("call.cloud", summary))
      }
    }

    if (digits.isNotEmpty()) {
      PhoneShieldStorage.cacheRiskMax(prefs, digits, score)
      if (score >= threshold.block) {
        PhoneShieldStorage.addBlocked(prefs, digits)
      }
    }

    val verdict = RiskContract.Verdict(
      surface = RiskContract.Surface.CALL,
      riskScore = score.coerceIn(0, 100),
      attribution = attribution,
      modelVersion = when (attribution) {
        RiskContract.Attribution.CLOUD_ESCALATED -> "cloud-call-v1"
        RiskContract.Attribution.CACHE -> "call-cache-v1"
        else -> "call-heuristic-v1"
      },
      signals = signals,
      summary = summary,
      explanation = "Screened incoming call from ${displayNumber(rawNumber, digits)}.",
      action = when {
        score >= threshold.block -> "Call blocked — high risk caller."
        score >= threshold.warn -> "Suspicious caller — proceed with caution."
        else -> "Caller allowed."
      },
      latencyMs = System.currentTimeMillis() - started,
      threshold = threshold,
      payload = mapOf(
        "phoneNumber" to rawNumber,
        "digits" to digits,
        "kind" to "call",
      ),
    )

    emit(context, verdict, rawNumber, digits)

    val reject = score >= threshold.block
    if (reject) {
      ShieldNotifications.showBlockedCall(context, displayNumber(rawNumber, digits), summary)
    } else if (score >= threshold.warn) {
      ShieldNotifications.showIncomingCallWarning(context, displayNumber(rawNumber, digits), summary)
    }

    return Result(verdict, reject = reject)
  }

  fun toCallResponse(reject: Boolean): CallResponse =
    if (reject) {
      CallResponse.Builder()
        .setDisallowCall(true)
        .setRejectCall(true)
        .setSkipCallLog(false)
        .setSkipNotification(false)
        .build()
    } else {
      CallResponse.Builder()
        .setDisallowCall(false)
        .setRejectCall(false)
        .build()
    }

  private fun emit(context: Context, verdict: RiskContract.Verdict, rawNumber: String, digits: String) {
    ShieldEventBridge.emitVerdict(context, verdict)
    ShieldEventBridge.emitCall(context, rawNumber, digits, verdict.riskScore, verdict.summary)
    ShieldSyncWorker.runOnce(context.applicationContext)
  }

  private fun blockedVerdict(
    digits: String,
    rawNumber: String,
    started: Long,
    threshold: RiskContract.ThresholdPair,
  ): RiskContract.Verdict = RiskContract.Verdict(
    surface = RiskContract.Surface.CALL,
    riskScore = 100,
    attribution = RiskContract.Attribution.CACHE,
    modelVersion = "call-blocklist-v1",
    signals = listOf(RiskContract.Signal("call.blocked", "Number is on your Promonize block list.")),
    summary = "Blocked caller",
    explanation = "Rejected call from ${displayNumber(rawNumber, digits)}.",
    action = "Call blocked.",
    latencyMs = System.currentTimeMillis() - started,
    threshold = threshold,
    payload = mapOf("phoneNumber" to rawNumber, "digits" to digits, "kind" to "call"),
  )

  private fun displayNumber(raw: String, digits: String): String =
    raw.ifBlank { digits }.ifBlank { "Unknown" }
}
