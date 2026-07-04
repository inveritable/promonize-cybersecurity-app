package com.promonize.mobile

import android.app.Activity
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap

class PhoneShieldModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  init {
    reactContext.addLifecycleEventListener(object : com.facebook.react.bridge.LifecycleEventListener {
      override fun onHostResume() {
        ShieldEventBridge.drainPendingTo(reactContext)
      }
      override fun onHostPause() {}
      override fun onHostDestroy() {}
    })
  }

  override fun getName(): String = "PhoneShield"

  private fun prefs() =
    reactApplicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  @ReactMethod
  fun addBlockedNumber(raw: String) {
    val normalized = PhoneShieldStorage.normalizePhone(raw) ?: return
    PhoneShieldStorage.addBlocked(prefs(), normalized)
  }

  @ReactMethod
  fun removeBlockedNumber(raw: String) {
    val normalized = PhoneShieldStorage.normalizePhone(raw) ?: return
    PhoneShieldStorage.removeBlocked(prefs(), normalized)
  }

  @ReactMethod
  fun clearBlockedNumbers() {
    PhoneShieldStorage.clearBlocked(prefs())
  }

  @ReactMethod
  fun setBlockedNumbers(numbers: ReadableArray) {
    val set = HashSet<String>()
    for (i in 0 until numbers.size()) {
      val s = numbers.getString(i) ?: continue
      PhoneShieldStorage.normalizePhone(s)?.let { set.add(it) }
    }
    PhoneShieldStorage.setBlocked(prefs(), set)
  }

  @ReactMethod
  fun cacheNumberRisk(raw: String, riskScore: Int) {
    val key = PhoneShieldStorage.normalizePhone(raw) ?: return
    PhoneShieldStorage.cacheRiskMax(prefs(), key, riskScore)
  }

  @ReactMethod
  fun requestCallScreeningRole(promise: Promise) {
    val activity: Activity? = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "No activity")
      return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise.resolve(false)
      return
    }
    val roleManager = activity.getSystemService(RoleManager::class.java) ?: run {
      promise.resolve(false)
      return
    }
    if (!roleManager.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)) {
      promise.resolve(false)
      return
    }
    activity.startActivityForResult(
      roleManager.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING),
      REQ_CALL_SCREENING,
    )
    promise.resolve(true)
  }

  @ReactMethod
  fun getProtectionState(promise: Promise) {
    val ctx = reactApplicationContext
    val map: WritableMap = Arguments.createMap()
    map.putBoolean("accessibilityEnabled", ShieldAccessibilityService.isEnabled(ctx))
    map.putBoolean("notificationListenerEnabled", ShieldNotificationListenerService.isEnabled(ctx))
    map.putBoolean("foregroundServiceRunning", ShieldServiceState.foregroundRunning)
    val canDraw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(ctx) else true
    map.putBoolean("overlayPermission", canDraw)
    val foregroundDesired = prefs().getBoolean(KEY_FOREGROUND_ENABLED, false)
    map.putBoolean("foregroundDesired", foregroundDesired)
    promise.resolve(map)
  }

  @ReactMethod
  fun openAccessibilitySettings() {
    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    reactApplicationContext.startActivity(intent)
  }

  @ReactMethod
  fun openNotificationListenerSettings() {
    val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    reactApplicationContext.startActivity(intent)
  }

  @ReactMethod
  fun openOverlayPermissionSettings() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
    val intent = Intent(
      Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
      Uri.parse("package:" + reactApplicationContext.packageName),
    ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
    reactApplicationContext.startActivity(intent)
  }

  @ReactMethod
  fun startForegroundProtection() {
    prefs().edit().putBoolean(KEY_FOREGROUND_ENABLED, true).apply()
    ShieldForegroundService.start(reactApplicationContext)
  }

  @ReactMethod
  fun stopForegroundProtection() {
    prefs().edit().putBoolean(KEY_FOREGROUND_ENABLED, false).apply()
    ShieldForegroundService.stop(reactApplicationContext)
  }

  @ReactMethod
  fun setNotificationListenerEnabled(enabled: Boolean) {
    val pm = reactApplicationContext.packageManager
    val cn = ComponentName(reactApplicationContext, ShieldNotificationListenerService::class.java)
    val state = if (enabled)
      android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    else
      android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    pm.setComponentEnabledSetting(cn, state, android.content.pm.PackageManager.DONT_KILL_APP)
  }

  @ReactMethod
  fun allowlistPayload(key: String) {
    InterventionPolicy.addToAllowlist(reactApplicationContext, key)
  }

  @ReactMethod
  fun removeAllowlist(key: String) {
    InterventionPolicy.removeFromAllowlist(reactApplicationContext, key)
  }

  @ReactMethod
  fun getAllowlist(promise: Promise) {
    val items = InterventionPolicy.allowlistSnapshot(reactApplicationContext)
    val arr = Arguments.createArray()
    items.forEach { arr.pushString(it) }
    promise.resolve(arr)
  }

  @ReactMethod
  fun drainBufferedEvents() {
    ShieldEventBridge.drainPendingTo(reactApplicationContext)
  }

  @ReactMethod
  fun setRuntimeConfig(config: com.facebook.react.bridge.ReadableMap) {
    val ctx = reactApplicationContext
    if (config.hasKey("apiBaseUrl")) {
      ShieldRuntimeConfig.setApiBaseUrl(ctx, config.getString("apiBaseUrl"))
    }
    if (config.hasKey("authToken")) {
      ShieldRuntimeConfig.setAuthToken(ctx, config.getString("authToken"))
    }
    if (config.hasKey("thresholdOffset")) {
      ShieldRuntimeConfig.setThresholdOffset(ctx, config.getInt("thresholdOffset"))
    }
    if (config.hasKey("localModelEnabled")) {
      ShieldRuntimeConfig.setLocalModelEnabled(ctx, config.getBoolean("localModelEnabled"))
    }
    if (config.hasKey("cloudEscalationEnabled")) {
      ShieldRuntimeConfig.setCloudEscalationEnabled(ctx, config.getBoolean("cloudEscalationEnabled"))
    }
    if (config.hasKey("modelVersionOverride")) {
      ShieldRuntimeConfig.setModelVersionOverride(ctx, config.getString("modelVersionOverride"))
    }
    // Re-arm periodic sync in case API base URL just became available.
    ShieldSyncWorker.schedulePeriodic(ctx)
  }

  @ReactMethod
  fun getRuntimeConfig(promise: Promise) {
    val snap = ShieldRuntimeConfig.snapshot(reactApplicationContext)
    val map = Arguments.createMap()
    map.putString("apiBaseUrl", snap.apiBaseUrl)
    map.putBoolean("hasAuthToken", !snap.authToken.isNullOrBlank())
    map.putInt("thresholdOffset", snap.thresholdOffset)
    map.putBoolean("localModelEnabled", snap.localModelEnabled)
    map.putBoolean("cloudEscalationEnabled", snap.cloudEscalationEnabled)
    map.putBoolean("fallbackToHeuristic", snap.fallbackToHeuristic)
    map.putString("modelVersionOverride", snap.modelVersionOverride)
    promise.resolve(map)
  }

  @ReactMethod
  fun getQueueDepth(promise: Promise) {
    promise.resolve(ShieldEventStore.count(reactApplicationContext))
  }

  @ReactMethod
  fun flushNativeQueue() {
    ShieldSyncWorker.runOnce(reactApplicationContext)
  }

  @ReactMethod
  fun clearNativeQueue() {
    ShieldEventStore.clear(reactApplicationContext)
  }

  @ReactMethod
  fun resetFallbackFlag() {
    ShieldRuntimeConfig.setFallbackToHeuristic(reactApplicationContext, false)
  }

  companion object {
    const val PREFS_NAME = "phone_shield_prefs"
    private const val KEY_FOREGROUND_ENABLED = "foreground_protection_enabled"
    private const val REQ_CALL_SCREENING = 9101
  }
}
