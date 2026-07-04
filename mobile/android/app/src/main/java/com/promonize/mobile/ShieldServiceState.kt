package com.promonize.mobile

/** Shared in-process flags so JS layer can read native service liveness. */
object ShieldServiceState {
  @JvmField var accessibilityRunning: Boolean = false
  @JvmField var notificationListenerRunning: Boolean = false
  @JvmField var foregroundRunning: Boolean = false
}
