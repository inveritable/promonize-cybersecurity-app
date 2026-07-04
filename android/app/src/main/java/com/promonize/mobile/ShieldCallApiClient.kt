package com.promonize.mobile

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Best-effort HTTP lookups used during call screening. All calls are bounded
 * by tight timeouts so [CallScreeningService] can respond promptly.
 */
object ShieldCallApiClient {
  private const val CONNECT_MS = 1_500
  private const val READ_MS = 2_500

  data class CloudScanResult(
    val riskScore: Int,
    val summary: String?,
    val attribution: RiskContract.Attribution,
  )

  fun fetchReputationScore(context: Context, phoneNumber: String): CloudScanResult? {
    val cfg = ShieldRuntimeConfig.snapshot(context)
    if (!cfg.cloudEscalationEnabled) return null
    val base = cfg.apiBaseUrl ?: return null
    val encoded = URLEncoder.encode(phoneNumber, Charsets.UTF_8.name())
    val url = joinUrl(base, "/scan/number/reputation?phoneNumber=$encoded")
    val body = getJson(url, cfg.authToken) ?: return null
    if (!body.optBoolean("found", false)) return null
    val severity = body.optString("severity", "safe")
    val reports = body.optInt("reportCount", 0)
    val score = when (severity) {
      "dangerous", "high" -> 85
      "suspicious", "medium" -> 55
      else -> if (reports > 0) 40 else 0
    }
    if (score <= 0) return null
    return CloudScanResult(
      riskScore = score,
      summary = "Community reputation: $severity ($reports reports).",
      attribution = RiskContract.Attribution.CLOUD_ESCALATED,
    )
  }

  fun scanIncomingCallQuick(context: Context, phoneNumber: String): CloudScanResult? {
    val cfg = ShieldRuntimeConfig.snapshot(context)
    if (!cfg.cloudEscalationEnabled) return null
    val base = cfg.apiBaseUrl ?: return null
    val url = joinUrl(base, "/scan/call")
    val payload = JSONObject()
    payload.put("phoneNumber", phoneNumber)
    payload.put(
      "text",
      "Incoming call from $phoneNumber. Screen for IRS/government impersonation, gift-card payment demands, remote-access requests, and urgency pressure.",
    )
    payload.put("eventType", "call")
    val body = postJson(url, payload.toString(), cfg.authToken) ?: return null
    val score = body.optInt("risk_score", body.optInt("riskScore", 0))
    if (score <= 0) return null
    val verdict = body.optString("verdict", body.optString("summary", "Incoming call analyzed"))
    return CloudScanResult(
      riskScore = score.coerceIn(0, 100),
      summary = verdict,
      attribution = RiskContract.Attribution.CLOUD_ESCALATED,
    )
  }

  /**
   * Runs reputation + AI call scan in parallel with a hard deadline.
   */
  fun bestCloudScore(context: Context, phoneNumber: String, deadlineMs: Long = 2_200): CloudScanResult? {
    val pool = Executors.newFixedThreadPool(2)
    return try {
      val rep = pool.submit(Callable { fetchReputationScore(context, phoneNumber) })
      val ai = pool.submit(Callable { scanIncomingCallQuick(context, phoneNumber) })
      val repResult = try { rep.get(deadlineMs / 2, TimeUnit.MILLISECONDS) } catch (_: Exception) { null }
      val aiResult = try { ai.get(deadlineMs, TimeUnit.MILLISECONDS) } catch (_: Exception) { null }
      listOfNotNull(repResult, aiResult).maxByOrNull { it.riskScore }
    } finally {
      pool.shutdownNow()
    }
  }

  private fun getJson(urlString: String, authToken: String?): JSONObject? {
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = CONNECT_MS
        readTimeout = READ_MS
        setRequestProperty("Accept", "application/json")
        authToken?.let { setRequestProperty("Authorization", "Bearer $it") }
      }
      if (conn.responseCode !in 200..299) return null
      val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
      JSONObject(text)
    } catch (_: Exception) {
      null
    } finally {
      conn?.disconnect()
    }
  }

  private fun postJson(urlString: String, body: String, authToken: String?): JSONObject? {
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = CONNECT_MS
        readTimeout = READ_MS
        doOutput = true
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Accept", "application/json")
        authToken?.let { setRequestProperty("Authorization", "Bearer $it") }
      }
      conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      if (conn.responseCode !in 200..299) return null
      val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
      JSONObject(text)
    } catch (_: Exception) {
      null
    } finally {
      conn?.disconnect()
    }
  }

  private fun joinUrl(base: String, path: String): String {
    val b = base.trimEnd('/')
    val p = if (path.startsWith('/')) path else "/$path"
    return b + p
  }
}
