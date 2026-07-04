package com.promonize.mobile

import org.json.JSONArray
import org.json.JSONObject

/**
 * Native counterpart of `mobile/src/lib/riskContract.ts`.
 *
 * Every produced verdict (heuristic, local-model, cloud-escalated) MUST be
 * convertible to/from this shape so JS, native, and backend agree on:
 *   - score scale (0..100)
 *   - decision categories (allow/warn/block)
 *   - attribution (which path produced the verdict)
 *   - model version (lets us roll forward / fall back safely)
 *   - confidence (how sure the producer is)
 */
object RiskContract {
  const val VERSION = 1

  enum class Surface(val wire: String) {
    URL_OPEN("url-open"),
    NOTIFICATION("notification"),
    SEND("send"),
    CLIPBOARD("clipboard"),
    SMS("sms"),
    CALL("call"),
    SHARE("share");

    companion object {
      fun fromWire(value: String?): Surface = entries.firstOrNull { it.wire == value } ?: URL_OPEN
    }
  }

  enum class Attribution(val wire: String) {
    HEURISTIC_ONLY("heuristic_only"),
    LOCAL_MODEL("local_model"),
    CLOUD_ESCALATED("cloud_escalated"),
    OFFLINE_FALLBACK("offline_fallback"),
    CACHE("cache");

    companion object {
      fun fromWire(value: String?): Attribution =
        entries.firstOrNull { it.wire == value } ?: HEURISTIC_ONLY
    }
  }

  enum class Decision(val wire: String) {
    ALLOW("allow"),
    WARN("warn"),
    BLOCK("block");
  }

  enum class Severity(val wire: String) {
    SAFE("safe"),
    SUSPICIOUS("suspicious"),
    DANGEROUS("dangerous");
  }

  data class Signal(val id: String, val reason: String, val weight: Double? = null) {
    fun toJson(): JSONObject = JSONObject().apply {
      put("id", id)
      put("reason", reason)
      weight?.let { put("weight", it) }
    }
  }

  data class ThresholdPair(val warn: Int, val block: Int)

  /**
   * Defaults must match `DEFAULT_SURFACE_THRESHOLDS` in TS.
   */
  val DEFAULT_THRESHOLDS: Map<Surface, ThresholdPair> = mapOf(
    Surface.URL_OPEN to ThresholdPair(35, 70),
    Surface.NOTIFICATION to ThresholdPair(35, 75),
    Surface.SEND to ThresholdPair(50, 80),
    Surface.CLIPBOARD to ThresholdPair(30, 65),
    Surface.SMS to ThresholdPair(35, 70),
    Surface.CALL to ThresholdPair(35, 70),
    Surface.SHARE to ThresholdPair(35, 70),
  )

  data class Verdict(
    val surface: Surface,
    val riskScore: Int,
    val attribution: Attribution,
    val modelVersion: String,
    val signals: List<Signal> = emptyList(),
    val summary: String = "",
    val explanation: String? = null,
    val action: String? = null,
    val confidence: Double = defaultConfidence(attribution),
    val latencyMs: Long? = null,
    val threshold: ThresholdPair? = null,
    val payload: Map<String, Any?> = emptyMap(),
    val createdAt: Long = System.currentTimeMillis(),
  ) {
    val severity: Severity
      get() = when {
        riskScore >= 70 -> Severity.DANGEROUS
        riskScore >= 30 -> Severity.SUSPICIOUS
        else -> Severity.SAFE
      }

    val decision: Decision
      get() {
        val t = threshold ?: DEFAULT_THRESHOLDS[surface] ?: ThresholdPair(35, 70)
        return when {
          riskScore >= t.block -> Decision.BLOCK
          riskScore >= t.warn -> Decision.WARN
          else -> Decision.ALLOW
        }
      }

    fun toJson(): JSONObject {
      val obj = JSONObject()
      obj.put("contractVersion", VERSION)
      obj.put("surface", surface.wire)
      obj.put("riskScore", riskScore.coerceIn(0, 100))
      obj.put("severity", severity.wire)
      obj.put("decision", decision.wire)
      obj.put("confidence", confidence.coerceIn(0.0, 1.0))
      obj.put("attribution", attribution.wire)
      obj.put("modelVersion", modelVersion)
      val signalsJson = JSONArray()
      signals.forEach { signalsJson.put(it.toJson()) }
      obj.put("signals", signalsJson)
      obj.put("summary", summary)
      explanation?.let { obj.put("explanation", it) }
      action?.let { obj.put("action", it) }
      latencyMs?.let { obj.put("latencyMs", it) }
      threshold?.let {
        val t = JSONObject()
        t.put("warn", it.warn)
        t.put("block", it.block)
        obj.put("threshold", t)
      }
      if (payload.isNotEmpty()) {
        val p = JSONObject()
        for ((k, v) in payload) {
          when (v) {
            null -> p.put(k, JSONObject.NULL)
            is Number, is Boolean, is String -> p.put(k, v)
            else -> p.put(k, v.toString())
          }
        }
        obj.put("payload", p)
      }
      obj.put("createdAt", createdAt)
      return obj
    }

    fun toBridgePayload(): MutableMap<String, Any?> {
      val map = HashMap<String, Any?>()
      map["contractVersion"] = VERSION
      map["surface"] = surface.wire
      map["riskScore"] = riskScore.coerceIn(0, 100)
      map["severity"] = severity.wire
      map["decision"] = decision.wire
      map["confidence"] = confidence.coerceIn(0.0, 1.0)
      map["attribution"] = attribution.wire
      map["modelVersion"] = modelVersion
      map["summary"] = summary
      map["createdAt"] = createdAt
      latencyMs?.let { map["latencyMs"] = it }
      explanation?.let { map["explanation"] = it }
      action?.let { map["action"] = it }
      // Flatten signals into a comma-joined list for the bridge map (full JSON
      // version is preserved in the durable store).
      if (signals.isNotEmpty()) {
        map["signals"] = signals.joinToString("|") { "${it.id}:${it.reason}" }
      }
      // Common payload fields.
      payload.forEach { (k, v) -> map[k] = v }
      return map
    }

    companion object
  }

  fun defaultConfidence(attribution: Attribution): Double = when (attribution) {
    Attribution.CLOUD_ESCALATED -> 0.85
    Attribution.LOCAL_MODEL -> 0.65
    Attribution.CACHE -> 0.6
    Attribution.OFFLINE_FALLBACK -> 0.45
    Attribution.HEURISTIC_ONLY -> 0.4
  }

  fun fromJson(obj: JSONObject): Verdict {
    val surface = Surface.fromWire(obj.optString("surface", "url-open"))
    val attribution = Attribution.fromWire(obj.optString("attribution", "heuristic_only"))
    val signalsJson = obj.optJSONArray("signals")
    val signals = mutableListOf<Signal>()
    if (signalsJson != null) {
      for (i in 0 until signalsJson.length()) {
        val item = signalsJson.optJSONObject(i) ?: continue
        signals.add(
          Signal(
            id = item.optString("id", "signal"),
            reason = item.optString("reason", ""),
            weight = if (item.has("weight")) item.optDouble("weight") else null,
          ),
        )
      }
    }
    val payloadObj = obj.optJSONObject("payload")
    val payload = HashMap<String, Any?>()
    if (payloadObj != null) {
      val keys = payloadObj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        payload[k] = payloadObj.opt(k)
      }
    }
    val thresholdObj = obj.optJSONObject("threshold")
    val threshold = if (thresholdObj != null) {
      ThresholdPair(thresholdObj.optInt("warn", 35), thresholdObj.optInt("block", 70))
    } else null
    return Verdict(
      surface = surface,
      riskScore = obj.optInt("riskScore", 0),
      attribution = attribution,
      modelVersion = obj.optString("modelVersion", "unknown"),
      signals = signals,
      summary = obj.optString("summary", ""),
      explanation = if (obj.has("explanation")) obj.optString("explanation") else null,
      action = if (obj.has("action")) obj.optString("action") else null,
      confidence = obj.optDouble("confidence", defaultConfidence(attribution)),
      latencyMs = if (obj.has("latencyMs")) obj.optLong("latencyMs") else null,
      threshold = threshold,
      payload = payload,
      createdAt = obj.optLong("createdAt", System.currentTimeMillis()),
    )
  }
}
