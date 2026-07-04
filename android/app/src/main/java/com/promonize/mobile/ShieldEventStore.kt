package com.promonize.mobile

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/**
 * Durable, on-disk queue of risk events that must reach the backend regardless
 * of whether the React Native runtime is alive.
 *
 * Backed by SharedPreferences (a single JSON array under one key) so the
 * native services can persist events even when the app process is briefly torn
 * down by the OS. The store keeps retry metadata so the [ShieldSyncWorker]
 * can decide what to retry now vs. later, and gives every event a stable id
 * for backend idempotency.
 */
object ShieldEventStore {
  private const val PREFS = "promonize_shield_event_store_v1"
  private const val KEY_QUEUE = "queue"
  private const val MAX_EVENTS = 500
  private const val MAX_ATTEMPTS = 12

  private val nextSeq = AtomicLong(System.currentTimeMillis())

  data class Entry(
    val id: String,
    val verdict: RiskContract.Verdict,
    val attempts: Int = 0,
    val lastError: String? = null,
    val nextRetryAt: Long = 0L,
    val enqueuedAt: Long = System.currentTimeMillis(),
  ) {
    fun toJson(): JSONObject = JSONObject().apply {
      put("id", id)
      put("verdict", verdict.toJson())
      put("attempts", attempts)
      lastError?.let { put("lastError", it) }
      put("nextRetryAt", nextRetryAt)
      put("enqueuedAt", enqueuedAt)
    }

    companion object {
      fun fromJson(obj: JSONObject): Entry? = try {
        val verdictObj = obj.optJSONObject("verdict") ?: return null
        Entry(
          id = obj.optString("id", UUID.randomUUID().toString()),
          verdict = RiskContract.fromJson(verdictObj),
          attempts = obj.optInt("attempts", 0),
          lastError = if (obj.has("lastError")) obj.optString("lastError") else null,
          nextRetryAt = obj.optLong("nextRetryAt", 0L),
          enqueuedAt = obj.optLong("enqueuedAt", System.currentTimeMillis()),
        )
      } catch (_: Exception) {
        null
      }
    }
  }

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Synchronized
  fun enqueue(context: Context, verdict: RiskContract.Verdict): Entry {
    val entry = Entry(
      id = "evt_${nextSeq.incrementAndGet()}_${UUID.randomUUID().toString().take(8)}",
      verdict = verdict,
    )
    val all = readAll(context).toMutableList()
    all.add(entry)
    while (all.size > MAX_EVENTS) all.removeAt(0)
    writeAll(context, all)
    return entry
  }

  @Synchronized
  fun readAll(context: Context): List<Entry> {
    val raw = prefs(context).getString(KEY_QUEUE, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      val list = ArrayList<Entry>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        Entry.fromJson(obj)?.let { list.add(it) }
      }
      list
    } catch (_: Exception) {
      emptyList()
    }
  }

  @Synchronized
  fun pendingForRetry(context: Context, now: Long = System.currentTimeMillis()): List<Entry> {
    return readAll(context).filter { it.nextRetryAt <= now }
  }

  @Synchronized
  fun count(context: Context): Int = readAll(context).size

  @Synchronized
  fun markSuccess(context: Context, ids: Collection<String>) {
    if (ids.isEmpty()) return
    val remaining = readAll(context).filter { it.id !in ids }
    writeAll(context, remaining)
  }

  @Synchronized
  fun markFailure(context: Context, id: String, error: String?) {
    val all = readAll(context).toMutableList()
    val idx = all.indexOfFirst { it.id == id }
    if (idx == -1) return
    val entry = all[idx]
    val attempts = entry.attempts + 1
    if (attempts >= MAX_ATTEMPTS) {
      // Permanently drop; we don't want infinite retries.
      all.removeAt(idx)
    } else {
      val backoffMs = backoffFor(attempts)
      all[idx] = entry.copy(
        attempts = attempts,
        lastError = error,
        nextRetryAt = System.currentTimeMillis() + backoffMs,
      )
    }
    writeAll(context, all)
  }

  private fun backoffFor(attempts: Int): Long {
    // 30s, 1m, 2m, 5m, 10m, 30m, 1h, 2h, 4h, 8h, 12h, 24h
    val seconds = when (attempts) {
      1 -> 30L
      2 -> 60L
      3 -> 120L
      4 -> 300L
      5 -> 600L
      6 -> 1_800L
      7 -> 3_600L
      8 -> 7_200L
      9 -> 14_400L
      10 -> 28_800L
      11 -> 43_200L
      else -> 86_400L
    }
    return seconds * 1_000L
  }

  @Synchronized
  fun clear(context: Context) {
    prefs(context).edit().remove(KEY_QUEUE).apply()
  }

  private fun writeAll(context: Context, entries: List<Entry>) {
    val arr = JSONArray()
    entries.forEach { arr.put(it.toJson()) }
    prefs(context).edit().putString(KEY_QUEUE, arr.toString()).apply()
  }
}
