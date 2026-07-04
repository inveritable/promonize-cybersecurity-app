package com.promonize.mobile

import android.accessibilityservice.AccessibilityService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.TextUtils
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * System-wide pre-action interceptor.
 *
 * Watches for events from any app (browsers, messengers, mail) and, if the on-screen
 * content (or focused/clicked node) contains a high-risk URL or sensitive-info pattern,
 * surfaces a system overlay warning BEFORE the user proceeds.
 *
 * The user must explicitly enable this service from Android Settings → Accessibility.
 * That is required by Android and is the only sanctioned path for cross-app monitoring.
 */
class ShieldAccessibilityService : AccessibilityService() {

  private val recentUrlsScored = LinkedHashMap<String, Long>()

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    val type = event.eventType
    if (type != AccessibilityEvent.TYPE_VIEW_CLICKED &&
      type != AccessibilityEvent.TYPE_VIEW_FOCUSED &&
      type != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
      type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
    ) {
      return
    }

    val pkg = event.packageName?.toString() ?: ""
    if (pkg == applicationContext.packageName) return

    val texts = mutableListOf<String>()
    event.text?.forEach { item ->
      if (item != null) texts.add(item.toString())
    }
    val source: AccessibilityNodeInfo? = event.source
    if (source != null) {
      collectText(source, texts, depth = 0)
    }
    if (texts.isEmpty()) return

    val combined = texts.joinToString(separator = " ").trim()
    if (combined.isEmpty()) return

    val firstUrl = ShieldHeuristics.extractFirstUrl(combined)
    if (firstUrl != null) {
      handleUrlSeen(firstUrl, pkg)
    }

    if (type == AccessibilityEvent.TYPE_VIEW_CLICKED || type == AccessibilityEvent.TYPE_VIEW_FOCUSED) {
      val sendishContent = combined.lowercase()
      if (sendishContent.length in 6..2000 && (
          sendishContent.contains("password") ||
            sendishContent.contains("seed phrase") ||
            sendishContent.contains("recovery phrase") ||
            sendishContent.contains("private key") ||
            sendishContent.contains("one-time code") ||
            sendishContent.contains("otp")
          )
      ) {
        val verdict = scoreContent(combined, RiskContract.Surface.SEND, mapOf(
          "sourcePackage" to pkg,
          "preview" to combined.take(280),
        ))
        ShieldEventBridge.emitVerdict(this, verdict)
        if (verdict.decision == RiskContract.Decision.BLOCK) {
          maybePresentOverlay(
            kind = "send",
            riskScore = verdict.riskScore,
            title = "Sensitive info on screen",
            detail = verdict.signals.firstOrNull()?.reason
              ?: "This screen contains a secret you may be about to share.",
            payloadKey = "send-${combined.hashCode()}",
            sourcePackage = pkg,
            primarySignal = combined.take(180),
          )
        }
      }
    }
  }

  override fun onInterrupt() = Unit

  override fun onServiceConnected() {
    super.onServiceConnected()
    ShieldServiceState.accessibilityRunning = true
    ShieldEventBridge.emitServiceStateChanged(this)
  }

  override fun onUnbind(intent: Intent?): Boolean {
    ShieldServiceState.accessibilityRunning = false
    ShieldEventBridge.emitServiceStateChanged(this)
    return super.onUnbind(intent)
  }

  private fun collectText(node: AccessibilityNodeInfo, sink: MutableList<String>, depth: Int) {
    if (depth > 6) return
    val txt = node.text?.toString()
    if (!TextUtils.isEmpty(txt)) sink.add(txt!!)
    val cd = node.contentDescription?.toString()
    if (!TextUtils.isEmpty(cd)) sink.add(cd!!)
    val count = node.childCount
    for (i in 0 until count) {
      val child = node.getChild(i) ?: continue
      collectText(child, sink, depth + 1)
    }
  }

  private fun handleUrlSeen(url: String, pkg: String) {
    val now = System.currentTimeMillis()
    val last = recentUrlsScored[url]
    if (last != null && now - last < 30_000) return
    recentUrlsScored[url] = now
    if (recentUrlsScored.size > 64) {
      val it = recentUrlsScored.entries.iterator()
      if (it.hasNext()) {
        it.next(); it.remove()
      }
    }

    val verdict = scoreUrl(url, mapOf(
      "url" to url,
      "sourcePackage" to pkg,
    ))
    ShieldEventBridge.emitVerdict(this, verdict)

    if (verdict.decision == RiskContract.Decision.BLOCK &&
      InterventionPolicy.shouldShowOverlayFor(this, "url:$url")
    ) {
      maybePresentOverlay(
        kind = "url",
        riskScore = verdict.riskScore,
        title = "This looks like a scam. Are you sure?",
        detail = verdict.signals.firstOrNull()?.reason
          ?: "Multiple phishing-like signals on this link.",
        payloadKey = "url:$url",
        sourcePackage = pkg,
        primarySignal = url,
      )
    }
  }

  private fun scoreUrl(url: String, payload: Map<String, Any?>): RiskContract.Verdict {
    return try {
      LocalRiskModel.scoreUrl(this, url, RiskContract.Surface.URL_OPEN)
        .copy(payload = payload)
    } catch (_: Exception) {
      ShieldRuntimeConfig.setFallbackToHeuristic(this, true)
      ShieldHeuristics.toVerdict(
        surface = RiskContract.Surface.URL_OPEN,
        score = ShieldHeuristics.scoreUrl(url),
        attribution = RiskContract.Attribution.OFFLINE_FALLBACK,
        modelVersion = "heuristic-1.0.0",
        threshold = ShieldRuntimeConfig.thresholdsFor(this, RiskContract.Surface.URL_OPEN),
        payload = payload,
      )
    }
  }

  private fun scoreContent(
    text: String,
    surface: RiskContract.Surface,
    payload: Map<String, Any?>,
  ): RiskContract.Verdict {
    return try {
      LocalRiskModel.scoreText(this, text, surface, payload)
    } catch (_: Exception) {
      ShieldRuntimeConfig.setFallbackToHeuristic(this, true)
      ShieldHeuristics.toVerdict(
        surface = surface,
        score = ShieldHeuristics.scoreText(text),
        attribution = RiskContract.Attribution.OFFLINE_FALLBACK,
        modelVersion = "heuristic-1.0.0",
        threshold = ShieldRuntimeConfig.thresholdsFor(this, surface),
        payload = payload,
      )
    }
  }

  private fun maybePresentOverlay(
    kind: String,
    riskScore: Int,
    title: String,
    detail: String,
    payloadKey: String,
    sourcePackage: String,
    primarySignal: String,
  ) {
    if (!InterventionPolicy.shouldShowOverlayFor(this, payloadKey)) return
    val canDraw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      android.provider.Settings.canDrawOverlays(this)
    } else true
    if (!canDraw) {
      ShieldNotifications.showInterventionFallback(this, title, detail)
      return
    }
    val intent = Intent(this, ShieldOverlayActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      addFlags(Intent.FLAG_ACTIVITY_NO_HISTORY)
      addFlags(Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)
      putExtra(ShieldOverlayActivity.EXTRA_KIND, kind)
      putExtra(ShieldOverlayActivity.EXTRA_TITLE, title)
      putExtra(ShieldOverlayActivity.EXTRA_DETAIL, detail)
      putExtra(ShieldOverlayActivity.EXTRA_RISK_SCORE, riskScore)
      putExtra(ShieldOverlayActivity.EXTRA_PRIMARY_SIGNAL, primarySignal)
      putExtra(ShieldOverlayActivity.EXTRA_SOURCE_PACKAGE, sourcePackage)
      putExtra(ShieldOverlayActivity.EXTRA_PAYLOAD_KEY, payloadKey)
    }
    try {
      startActivity(intent)
    } catch (_: Exception) {
      ShieldNotifications.showInterventionFallback(this, title, detail)
    }
  }

  companion object {
    fun isEnabled(context: Context): Boolean {
      return try {
        val expected = ComponentName(context, ShieldAccessibilityService::class.java)
        val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as android.view.accessibility.AccessibilityManager
        @Suppress("DEPRECATION")
        val services = am.getEnabledAccessibilityServiceList(
          android.accessibilityservice.AccessibilityServiceInfo.FEEDBACK_ALL_MASK,
        )
        if (services.any { info ->
            val si = info.resolveInfo?.serviceInfo ?: return@any false
            componentNamesMatch(ComponentName(si.packageName, si.name), expected)
          }
        ) {
          return true
        }
        val flat = android.provider.Settings.Secure.getString(
          context.contentResolver,
          android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        )
        isComponentListed(flat, expected)
      } catch (_: Exception) {
        false
      }
    }
  }
}
