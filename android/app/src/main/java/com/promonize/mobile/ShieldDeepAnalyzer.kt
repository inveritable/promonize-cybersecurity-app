package com.promonize.mobile

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * HTTP client used by the [ShieldSyncWorker] to escalate native verdicts to
 * the cloud deep analyzer. Implemented with `HttpURLConnection` so we don't
 * pull a new HTTP dependency into the native module.
 *
 * The contract is intentionally simple: we POST the durable queue entries to
 * `/shield/events/sync`. The server may return per-entry decisions and an
 * optional re-scored verdict the client should adopt.
 */
object ShieldDeepAnalyzer {

  private const val TIMEOUT_CONNECT_MS = 4_000
  private const val TIMEOUT_READ_MS = 6_000
  private const val MAX_BATCH = 25

  data class SyncResult(
    val acceptedIds: Set<String>,
    val rejectedIds: Set<String>,
    val rescored: Map<String, RiskContract.Verdict>,
    val transportFailed: Boolean,
    val error: String? = null,
  )

  fun syncBatch(context: Context, entries: List<ShieldEventStore.Entry>): SyncResult {
    if (entries.isEmpty()) {
      return SyncResult(emptySet(), emptySet(), emptyMap(), transportFailed = false)
    }
    val cfg = ShieldRuntimeConfig.snapshot(context)
    val baseUrl = cfg.apiBaseUrl
      ?: return SyncResult(emptySet(), emptySet(), emptyMap(), transportFailed = true, error = "no_api_base_url")
    val url = try {
      URL(joinUrl(baseUrl, "/shield/events/sync"))
    } catch (e: Exception) {
      return SyncResult(emptySet(), emptySet(), emptyMap(), transportFailed = true, error = e.message)
    }

    val batch = entries.take(MAX_BATCH)
    val body = buildBody(batch, cfg)

    var conn: HttpURLConnection? = null
    return try {
      conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = TIMEOUT_CONNECT_MS
        readTimeout = TIMEOUT_READ_MS
        doOutput = true
        doInput = true
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Accept", "application/json")
        cfg.authToken?.let { setRequestProperty("Authorization", "Bearer $it") }
      }
      conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      val code = conn.responseCode
      if (code in 200..299) {
        val response = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        parseResponse(batch, response)
      } else {
        val err = try {
          conn.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
        } catch (_: Exception) { null }
        // Server-side rejection (4xx) — do NOT treat as transport failure so
        // the worker doesn't infinitely retry obviously bad payloads.
        val transport = code !in 400..499
        SyncResult(
          acceptedIds = emptySet(),
          rejectedIds = if (!transport) batch.map { it.id }.toSet() else emptySet(),
          rescored = emptyMap(),
          transportFailed = transport,
          error = "http_$code:${err?.take(200) ?: ""}",
        )
      }
    } catch (e: Exception) {
      SyncResult(emptySet(), emptySet(), emptyMap(), transportFailed = true, error = e.message)
    } finally {
      conn?.disconnect()
    }
  }

  private fun buildBody(batch: List<ShieldEventStore.Entry>, cfg: ShieldRuntimeConfig.Snapshot): String {
    val obj = JSONObject()
    obj.put("contractVersion", RiskContract.VERSION)
    obj.put("modelHints", JSONObject().apply {
      put("localModelEnabled", cfg.localModelEnabled)
      put("cloudEscalationEnabled", cfg.cloudEscalationEnabled)
      put("modelVersionOverride", cfg.modelVersionOverride ?: JSONObject.NULL)
    })
    val arr = JSONArray()
    batch.forEach { entry ->
      val item = JSONObject()
      item.put("id", entry.id)
      item.put("attempts", entry.attempts)
      item.put("verdict", entry.verdict.toJson())
      arr.put(item)
    }
    obj.put("entries", arr)
    return obj.toString()
  }

  private fun parseResponse(batch: List<ShieldEventStore.Entry>, body: String): SyncResult {
    val obj = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
    val results = obj.optJSONArray("results")
    val accepted = HashSet<String>()
    val rejected = HashSet<String>()
    val rescored = HashMap<String, RiskContract.Verdict>()

    if (results == null) {
      // Fallback: treat 200 OK without per-entry results as success for the
      // entire batch (idempotent contract).
      return SyncResult(batch.map { it.id }.toSet(), emptySet(), emptyMap(), transportFailed = false)
    }
    for (i in 0 until results.length()) {
      val item = results.optJSONObject(i) ?: continue
      val id = item.optString("id", "").takeIf { it.isNotBlank() } ?: continue
      val status = item.optString("status", "accepted")
      when (status) {
        "rejected" -> rejected.add(id)
        else -> accepted.add(id)
      }
      val rescoredObj = item.optJSONObject("verdict")
      if (rescoredObj != null) {
        try {
          rescored[id] = RiskContract.fromJson(rescoredObj)
        } catch (_: Exception) {
        }
      }
    }
    // Anything in the batch the server didn't acknowledge — leave queued.
    return SyncResult(accepted, rejected, rescored, transportFailed = false)
  }

  private fun joinUrl(base: String, path: String): String {
    val b = base.trimEnd('/')
    val p = if (path.startsWith('/')) path else "/$path"
    return b + p
  }
}
