package com.promonize.mobile

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * OS-wide passive watcher of incoming notifications. Used to catch scam-like
 * messages from messaging/email apps even before the user opens them.
 */
class ShieldNotificationListenerService : NotificationListenerService() {

  override fun onListenerConnected() {
    super.onListenerConnected()
    ShieldServiceState.notificationListenerRunning = true
    ShieldEventBridge.emitServiceStateChanged(this)
  }

  override fun onListenerDisconnected() {
    ShieldServiceState.notificationListenerRunning = false
    ShieldEventBridge.emitServiceStateChanged(this)
    super.onListenerDisconnected()
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == applicationContext.packageName) return

    val extras = sbn.notification?.extras ?: return
    val title = extras.getCharSequence("android.title")?.toString().orEmpty()
    val text = extras.getCharSequence("android.text")?.toString().orEmpty()
    val bigText = extras.getCharSequence("android.bigText")?.toString().orEmpty()
    val composite = listOf(title, text, bigText).filter { it.isNotBlank() }.joinToString("\n").trim()
    if (composite.isEmpty()) return

    val firstUrl = ShieldHeuristics.extractFirstUrl(composite)
    val payload = mapOf(
      "sourcePackage" to pkg,
      "title" to title,
      "preview" to composite.take(280),
      "url" to (firstUrl ?: ""),
    )
    val verdict = try {
      LocalRiskModel.scoreText(this, composite, RiskContract.Surface.NOTIFICATION, payload)
    } catch (_: Exception) {
      ShieldRuntimeConfig.setFallbackToHeuristic(this, true)
      ShieldHeuristics.toVerdict(
        surface = RiskContract.Surface.NOTIFICATION,
        score = ShieldHeuristics.scoreText(composite),
        attribution = RiskContract.Attribution.OFFLINE_FALLBACK,
        modelVersion = "heuristic-1.0.0",
        threshold = ShieldRuntimeConfig.thresholdsFor(this, RiskContract.Surface.NOTIFICATION),
        payload = payload,
      )
    }
    if (verdict.decision == RiskContract.Decision.ALLOW) return

    ShieldEventBridge.emitVerdict(this, verdict)

    if (verdict.decision == RiskContract.Decision.BLOCK) {
      ShieldNotifications.showInterventionFallback(
        this,
        "Possible scam notification",
        verdict.signals.firstOrNull()?.reason ?: "Open Promonize to review before tapping.",
      )
    }
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {}

  companion object {
    fun isEnabled(context: Context): Boolean {
      return try {
        val expected = ComponentName(context, ShieldNotificationListenerService::class.java)
        val flat = android.provider.Settings.Secure.getString(
          context.contentResolver,
          "enabled_notification_listeners",
        )
        isComponentListed(flat, expected)
      } catch (_: Exception) {
        false
      }
    }

    fun supports(context: Context): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2
  }
}
