package com.promonize.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Re-arms the long-running shield as soon as the device finishes booting so users
 * don't have to manually open Promonize after restart.
 */
class ShieldBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED &&
      action != "android.intent.action.QUICKBOOT_POWERON"
    ) {
      return
    }
    val prefs = context.getSharedPreferences("phone_shield_prefs", Context.MODE_PRIVATE)
    val shouldRun = prefs.getBoolean("foreground_protection_enabled", false)
    if (shouldRun) {
      ShieldForegroundService.start(context)
    }
    // Re-arm the periodic deep-analysis sync worker on boot regardless of the
    // foreground service desire, so queued events get a chance to flush even
    // when always-on protection is disabled.
    try {
      ShieldSyncWorker.schedulePeriodic(context)
    } catch (_: Exception) {
    }
  }
}
