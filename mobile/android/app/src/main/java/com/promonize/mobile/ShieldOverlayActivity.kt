package com.promonize.mobile

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * System-overlay confirmation activity that hosts the "This looks like a scam.
 * Are you sure?" prompt. Shown above the originating app while it is still focused
 * (FLAG_ACTIVITY_NEW_TASK + transparent theme give the floating prompt feel).
 */
class ShieldOverlayActivity : Activity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    requestTransparentWindow()

    val kind = intent.getStringExtra(EXTRA_KIND) ?: "url"
    val title = intent.getStringExtra(EXTRA_TITLE) ?: "This looks like a scam. Are you sure?"
    val detail = intent.getStringExtra(EXTRA_DETAIL) ?: "Promonize detected risky signals."
    val riskScore = intent.getIntExtra(EXTRA_RISK_SCORE, 0)
    val primarySignal = intent.getStringExtra(EXTRA_PRIMARY_SIGNAL).orEmpty()
    val sourcePackage = intent.getStringExtra(EXTRA_SOURCE_PACKAGE).orEmpty()
    val payloadKey = intent.getStringExtra(EXTRA_PAYLOAD_KEY).orEmpty()

    setContentView(buildView(kind, title, detail, riskScore, primarySignal, sourcePackage, payloadKey))

    ShieldEventBridge.emitInterception(
      this,
      kind = "overlay-shown",
      riskScore = riskScore,
      severity = ShieldHeuristics.severityLabel(riskScore),
      summary = title,
      payload = mapOf(
        "sourcePackage" to sourcePackage,
        "primarySignal" to primarySignal,
        "kind" to kind,
      ),
    )
  }

  private fun requestTransparentWindow() {
    window.setBackgroundDrawable(ColorDrawable(0xCC000000.toInt()))
    window.setLayout(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
  }

  private fun buildView(
    kind: String,
    title: String,
    detail: String,
    riskScore: Int,
    primarySignal: String,
    sourcePackage: String,
    payloadKey: String,
  ): View {
    val ctx = this
    val density = resources.displayMetrics.density
    fun dp(v: Int) = (v * density).toInt()

    val outer = LinearLayout(ctx).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(20), dp(20), dp(20), dp(20))
    }

    val card = LinearLayout(ctx).apply {
      orientation = LinearLayout.VERTICAL
      val bg = GradientDrawable().apply {
        cornerRadius = dp(20).toFloat()
        setColor(Color.parseColor("#0F172A"))
        setStroke(dp(1), Color.parseColor("#7F1D1D"))
      }
      background = bg
      setPadding(dp(22), dp(22), dp(22), dp(22))
    }

    val titleView = TextView(ctx).apply {
      text = title
      setTextColor(Color.parseColor("#FCA5A5"))
      textSize = 18f
      setPadding(0, 0, 0, dp(8))
    }
    card.addView(titleView)

    val detailView = TextView(ctx).apply {
      text = detail
      setTextColor(Color.parseColor("#E2E8F0"))
      textSize = 14f
      setPadding(0, 0, 0, dp(10))
    }
    card.addView(detailView)

    if (primarySignal.isNotEmpty()) {
      val sigView = TextView(ctx).apply {
        text = if (primarySignal.length > 220) primarySignal.substring(0, 220) + "…" else primarySignal
        setTextColor(Color.parseColor("#94A3B8"))
        textSize = 12f
        setPadding(0, 0, 0, dp(8))
      }
      card.addView(sigView)
    }

    val scoreView = TextView(ctx).apply {
      text = "Risk score: $riskScore/100  ·  Source: ${sourcePackage.ifEmpty { "unknown" }}"
      setTextColor(Color.parseColor("#94A3B8"))
      textSize = 11f
      setPadding(0, 0, 0, dp(16))
    }
    card.addView(scoreView)

    val buttonsRow = LinearLayout(ctx).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.END
    }

    val cancelBtn = Button(ctx).apply {
      text = "Cancel"
      setTextColor(Color.WHITE)
      background = GradientDrawable().apply {
        cornerRadius = dp(12).toFloat()
        setColor(Color.parseColor("#0EA5E9"))
      }
      setOnClickListener {
        InterventionPolicy.recordOutcome(ctx, payloadKey, "cancel")
        ShieldEventBridge.emitInterception(
          ctx,
          kind = "overlay-decision",
          riskScore = riskScore,
          severity = ShieldHeuristics.severityLabel(riskScore),
          summary = "User cancelled risky action",
          payload = mapOf("decision" to "cancel", "kind" to kind, "payloadKey" to payloadKey),
        )
        finish()
      }
    }

    val analyzeBtn = Button(ctx).apply {
      text = "Analyze"
      setTextColor(Color.parseColor("#E2E8F0"))
      background = GradientDrawable().apply {
        cornerRadius = dp(12).toFloat()
        setColor(Color.parseColor("#1E293B"))
        setStroke(dp(1), Color.parseColor("#334155"))
      }
      setOnClickListener {
        InterventionPolicy.recordOutcome(ctx, payloadKey, "analyze")
        ShieldEventBridge.emitInterception(
          ctx,
          kind = "overlay-decision",
          riskScore = riskScore,
          severity = ShieldHeuristics.severityLabel(riskScore),
          summary = "User asked Promonize to analyze",
          payload = mapOf("decision" to "analyze", "kind" to kind, "primarySignal" to primarySignal),
        )
        try {
          val deepLink = Uri.parse("promonize://review?signal=" + Uri.encode(primarySignal))
          val open = Intent(Intent.ACTION_VIEW, deepLink).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          startActivity(open)
        } catch (_: Exception) {
          val open = packageManager.getLaunchIntentForPackage(packageName)
          if (open != null) {
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(open)
          }
        }
        finish()
      }
    }

    val proceedBtn = Button(ctx).apply {
      text = "Proceed anyway"
      setTextColor(Color.parseColor("#FCA5A5"))
      background = GradientDrawable().apply {
        cornerRadius = dp(12).toFloat()
        setColor(Color.parseColor("#1F1418"))
        setStroke(dp(1), Color.parseColor("#7F1D1D"))
      }
      setOnClickListener {
        InterventionPolicy.recordOutcome(ctx, payloadKey, "proceed")
        ShieldEventBridge.emitInterception(
          ctx,
          kind = "overlay-decision",
          riskScore = riskScore,
          severity = ShieldHeuristics.severityLabel(riskScore),
          summary = "User chose to proceed despite risk",
          payload = mapOf("decision" to "proceed", "kind" to kind, "payloadKey" to payloadKey),
        )
        finish()
      }
    }

    val space1 = View(ctx).apply { layoutParams = LinearLayout.LayoutParams(dp(8), 0) }
    val space2 = View(ctx).apply { layoutParams = LinearLayout.LayoutParams(dp(8), 0) }

    buttonsRow.addView(analyzeBtn)
    buttonsRow.addView(space1)
    buttonsRow.addView(proceedBtn)
    buttonsRow.addView(space2)
    buttonsRow.addView(cancelBtn)

    card.addView(buttonsRow)
    outer.addView(card)
    return outer
  }

  companion object {
    const val EXTRA_KIND = "kind"
    const val EXTRA_TITLE = "title"
    const val EXTRA_DETAIL = "detail"
    const val EXTRA_RISK_SCORE = "riskScore"
    const val EXTRA_PRIMARY_SIGNAL = "primarySignal"
    const val EXTRA_SOURCE_PACKAGE = "sourcePackage"
    const val EXTRA_PAYLOAD_KEY = "payloadKey"
  }
}
