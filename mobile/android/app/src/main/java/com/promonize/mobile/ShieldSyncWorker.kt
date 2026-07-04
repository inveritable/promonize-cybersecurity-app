package com.promonize.mobile

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Drains [ShieldEventStore] to the cloud deep analyzer on a periodic schedule
 * AND on demand. Runs even when the React Native runtime is not alive,
 * so deep analysis + backend sync no longer depend on JS being mounted.
 */
class ShieldSyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

  override fun doWork(): Result {
    val ctx = applicationContext
    val cfg = ShieldRuntimeConfig.snapshot(ctx)
    if (!cfg.cloudEscalationEnabled) return Result.success()
    if (cfg.apiBaseUrl.isNullOrBlank()) return Result.success()

    val pending = ShieldEventStore.pendingForRetry(ctx)
    if (pending.isEmpty()) return Result.success()

    val sync = ShieldDeepAnalyzer.syncBatch(ctx, pending)
    if (sync.acceptedIds.isNotEmpty()) {
      ShieldEventStore.markSuccess(ctx, sync.acceptedIds)
    }
    if (sync.rejectedIds.isNotEmpty()) {
      // 4xx rejections — drop them so we don't spin forever.
      ShieldEventStore.markSuccess(ctx, sync.rejectedIds)
    }

    // Re-emit rescored verdicts so the JS side / native intervention systems
    // can update intervention decisions if the cloud decided differently.
    sync.rescored.forEach { (_, verdict) ->
      ShieldEventBridge.emitVerdict(ctx, verdict, alsoPersist = false)
    }

    if (sync.transportFailed) {
      pending
        .filter { it.id !in sync.acceptedIds && it.id !in sync.rejectedIds }
        .forEach { ShieldEventStore.markFailure(ctx, it.id, sync.error) }
      return Result.retry()
    }

    return Result.success()
  }

  companion object {
    private const val UNIQUE_PERIODIC = "promonize_shield_sync_periodic"
    private const val UNIQUE_ONESHOT = "promonize_shield_sync_oneshot"

    fun schedulePeriodic(context: Context) {
      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
      val req = PeriodicWorkRequestBuilder<ShieldSyncWorker>(15, TimeUnit.MINUTES)
        .setConstraints(constraints)
        .setBackoffCriteria(
          androidx.work.BackoffPolicy.EXPONENTIAL,
          30,
          TimeUnit.SECONDS,
        )
        .build()
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(
        UNIQUE_PERIODIC,
        ExistingPeriodicWorkPolicy.KEEP,
        req,
      )
    }

    fun runOnce(context: Context) {
      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
      val req = OneTimeWorkRequestBuilder<ShieldSyncWorker>()
        .setConstraints(constraints)
        .build()
      WorkManager.getInstance(context).enqueueUniqueWork(
        UNIQUE_ONESHOT,
        ExistingWorkPolicy.REPLACE,
        req,
      )
    }
  }
}
