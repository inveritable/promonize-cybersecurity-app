package com.promonize.mobile

import android.content.Context
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Routes risk verdicts and lifecycle state to the JS layer (when alive) AND
 * to the durable [ShieldEventStore] so deep analysis + sync can continue when
 * JS is not running.
 *
 * Three responsibilities:
 *  1. Persist verdicts in the durable store and request an immediate sync.
 *  2. Best-effort emit to the JS side so the UI can update live.
 *  3. Buffer events when JS is down, then drain when [drainPendingTo] runs
 *     (called from the React module on host resume).
 */
object ShieldEventBridge {

  data class PendingEvent(
    val eventName: String,
    val payload: Map<String, Any?>,
    val createdAt: Long = System.currentTimeMillis(),
  )

  private val pending = ArrayDeque<PendingEvent>()
  private const val MAX_PENDING = 64

  /**
   * Emit a fully-formed [RiskContract.Verdict]. Persists to [ShieldEventStore]
   * (so the [ShieldSyncWorker] can deliver it to the cloud) and best-effort
   * forwards it over the JS bridge so the UI can react in real time.
   */
  fun emitVerdict(context: Context, verdict: RiskContract.Verdict, alsoPersist: Boolean = true) {
    if (alsoPersist) {
      try {
        ShieldEventStore.enqueue(context, verdict)
        ShieldSyncWorker.runOnce(context)
      } catch (_: Exception) {
        // Persistence is best-effort; never block the intervention pipeline.
      }
    }
    val payload = verdict.toBridgePayload()
    if (!emit(context, "PromonizeInterception", payload)) {
      enqueue("PromonizeInterception", payload)
    }
  }

  fun emitSms(context: Context, address: String, body: String) {
    val payload = mapOf(
      "address" to address,
      "body" to body,
    )
    if (!emit(context, "PhoneShieldSms", payload)) {
      enqueue("PhoneShieldSms", payload)
    }
  }

  fun emitCall(
    context: Context,
    phoneNumber: String,
    digits: String,
    riskScore: Int,
    summary: String,
  ) {
    val payload = mapOf(
      "phoneNumber" to phoneNumber,
      "digits" to digits,
      "riskScore" to riskScore,
      "summary" to summary,
    )
    if (!emit(context, "PhoneShieldCall", payload)) {
      enqueue("PhoneShieldCall", payload)
    }
  }

  /**
   * Legacy emitter kept for callers that haven't been upgraded to verdicts yet.
   * Internally synthesizes a heuristic-attributed verdict so the durable
   * pipeline still picks the event up.
   */
  fun emitInterception(
    context: Context,
    kind: String,
    riskScore: Int,
    severity: String,
    summary: String,
    payload: Map<String, Any?> = emptyMap(),
  ) {
    val surface = surfaceFromKind(kind)
    val verdict = RiskContract.Verdict(
      surface = surface,
      riskScore = riskScore.coerceIn(0, 100),
      attribution = RiskContract.Attribution.HEURISTIC_ONLY,
      modelVersion = "legacy-emitInterception",
      signals = if (summary.isBlank()) emptyList() else listOf(RiskContract.Signal("legacy", summary)),
      summary = summary,
      payload = payload,
    )
    emitVerdict(context, verdict)
  }

  fun emitServiceStateChanged(context: Context) {
    val payload = mapOf(
      "accessibilityRunning" to ShieldServiceState.accessibilityRunning,
      "notificationListenerRunning" to ShieldServiceState.notificationListenerRunning,
      "foregroundRunning" to ShieldServiceState.foregroundRunning,
    )
    if (!emit(context, "PromonizeShieldState", payload)) {
      enqueue("PromonizeShieldState", payload)
    }
  }

  fun drainPendingTo(reactContext: ReactApplicationContext) {
    val emitter = try {
      reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
    } catch (_: Exception) {
      return
    }
    while (pending.isNotEmpty()) {
      val event = pending.removeFirst()
      try {
        emitter.emit(event.eventName, toWritableMap(event.payload))
      } catch (_: Exception) {
      }
    }
  }

  private fun surfaceFromKind(kind: String): RiskContract.Surface = when (kind) {
    "url" -> RiskContract.Surface.URL_OPEN
    "notification" -> RiskContract.Surface.NOTIFICATION
    "send" -> RiskContract.Surface.SEND
    "clipboard" -> RiskContract.Surface.CLIPBOARD
    "sms" -> RiskContract.Surface.SMS
    "call" -> RiskContract.Surface.CALL
    "share" -> RiskContract.Surface.SHARE
    else -> RiskContract.Surface.URL_OPEN
  }

  private fun emit(context: Context, name: String, payload: Map<String, Any?>): Boolean {
    return try {
      val app = context.applicationContext as? ReactApplication ?: return false
      val reactContext =
        app.reactNativeHost.reactInstanceManager.currentReactContext as? ReactApplicationContext
          ?: return false
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(name, toWritableMap(payload))
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun enqueue(name: String, payload: Map<String, Any?>) {
    pending.addLast(PendingEvent(name, payload))
    while (pending.size > MAX_PENDING) {
      pending.removeFirst()
    }
  }

  private fun toWritableMap(payload: Map<String, Any?>): WritableMap {
    val map = Arguments.createMap()
    for ((key, value) in payload) {
      when (value) {
        null -> map.putNull(key)
        is Boolean -> map.putBoolean(key, value)
        is Int -> map.putInt(key, value)
        is Long -> map.putDouble(key, value.toDouble())
        is Double -> map.putDouble(key, value)
        is Float -> map.putDouble(key, value.toDouble())
        is String -> map.putString(key, value)
        else -> map.putString(key, value.toString())
      }
    }
    return map
  }
}
