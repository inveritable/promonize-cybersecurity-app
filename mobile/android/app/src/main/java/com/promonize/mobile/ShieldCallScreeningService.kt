package com.promonize.mobile

import android.content.Context
import android.telecom.Call
import android.telecom.CallScreeningService

/**
 * Default Android call-screening integration. Uses [ShieldCallAnalyzer] for
 * cached risk, heuristics, and optional cloud AI before allowing the ring.
 */
class ShieldCallScreeningService : CallScreeningService() {

  override fun onScreenCall(callDetails: Call.Details) {
    val handle = callDetails.handle
    val raw = handle?.schemeSpecificPart ?: ""
    val digits = raw.filter { it.isDigit() }.takeLast(15)
    val result = ShieldCallAnalyzer.analyze(this, raw, digits)
    respondToCall(callDetails, ShieldCallAnalyzer.toCallResponse(result.reject))
  }
}
