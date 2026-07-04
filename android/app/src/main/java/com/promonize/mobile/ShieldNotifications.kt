package com.promonize.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

object ShieldNotifications {
  private const val CHANNEL_ID = "phone_shield_alerts"
  private const val CHANNEL_NAME = "Phone Shield"
  private const val INTERVENTION_CHANNEL_ID = "promonize_intervention_alerts"
  private const val INTERVENTION_CHANNEL_NAME = "Pre-action warnings"

  private fun ensureChannel(
    context: Context,
    id: String = CHANNEL_ID,
    name: String = CHANNEL_NAME,
    importance: Int = NotificationManager.IMPORTANCE_HIGH,
  ) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (mgr.getNotificationChannel(id) != null) return
    val channel = NotificationChannel(id, name, importance)
    mgr.createNotificationChannel(channel)
  }

  fun showSuspiciousSms(context: Context, address: String) {
    ensureChannel(context)
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setContentTitle("Promonize \u00b7 Suspicious SMS")
      .setContentText("Heuristic match from $address \u2014 open Promonize before you reply or tap links.")
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .build()
    mgr.notify((address + System.currentTimeMillis()).hashCode() and 0x7fffffff, notification)
  }

  fun showIncomingCallWarning(context: Context, number: String, detail: String) {
    ensureChannel(context)
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setContentTitle("Promonize \u00b7 Suspicious caller")
      .setContentText("$number — $detail")
      .setStyle(NotificationCompat.BigTextStyle().bigText("$number — $detail"))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .build()
    mgr.notify(("call-warn-$number").hashCode() and 0x7fffffff, notification)
  }

  fun showBlockedCall(context: Context, number: String, detail: String) {
    ensureChannel(context)
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setContentTitle("Promonize \u00b7 Call blocked")
      .setContentText("Blocked high-risk call from $number.")
      .setStyle(NotificationCompat.BigTextStyle().bigText("Blocked high-risk call from $number. $detail"))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .build()
    mgr.notify(("call-block-$number").hashCode() and 0x7fffffff, notification)
  }

  fun showInterventionFallback(context: Context, title: String, detail: String) {
    ensureChannel(context, INTERVENTION_CHANNEL_ID, INTERVENTION_CHANNEL_NAME)
    val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val pendingFlags =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_IMMUTABLE
      else 0
    val pending: PendingIntent? = launch?.let {
      PendingIntent.getActivity(context, 1, it, PendingIntent.FLAG_UPDATE_CURRENT or pendingFlags)
    }
    val notification = NotificationCompat.Builder(context, INTERVENTION_CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setContentTitle(title)
      .setContentText(detail)
      .setStyle(NotificationCompat.BigTextStyle().bigText(detail))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(pending)
      .build()
    mgr.notify(("intervention" + System.currentTimeMillis()).hashCode() and 0x7fffffff, notification)
  }
}
