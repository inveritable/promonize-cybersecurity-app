package com.promonize.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * Long-running foreground service so the OS does not aggressively kill our
 * AccessibilityService / NotificationListenerService when the app UI is closed.
 */
class ShieldForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    ensureChannel()
    startForeground(NOTIFICATION_ID, buildNotification())
    ShieldServiceState.foregroundRunning = true
    ShieldEventBridge.emitServiceStateChanged(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    return START_STICKY
  }

  override fun onDestroy() {
    ShieldServiceState.foregroundRunning = false
    ShieldEventBridge.emitServiceStateChanged(this)
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val existing = mgr.getNotificationChannel(CHANNEL_ID)
    if (existing != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Always-on protection", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Lets Promonize keep watching for scams across apps."
      setShowBadge(false)
    }
    mgr.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingFlags =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_IMMUTABLE
      else 0
    val pending: PendingIntent? = launchIntent?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or pendingFlags)
    }

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setContentTitle("Promonize is protecting you")
      .setContentText("Watching for scams across apps before you act.")
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setContentIntent(pending)
      .build()
  }

  companion object {
    private const val CHANNEL_ID = "promonize_protection_persistent"
    private const val NOTIFICATION_ID = 7421

    fun start(context: Context) {
      val intent = Intent(context, ShieldForegroundService::class.java)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (_: Exception) {
      }
    }

    fun stop(context: Context) {
      try {
        context.stopService(Intent(context, ShieldForegroundService::class.java))
      } catch (_: Exception) {
      }
    }
  }
}
