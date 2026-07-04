package com.promonize.mobile

import android.content.ComponentName

/** Match enabled-service entries that may use relative (.Service) or fully qualified class names. */
fun componentNamesMatch(parsed: ComponentName, expected: ComponentName): Boolean {
  if (parsed.packageName != expected.packageName) return false
  if (parsed == expected) return true
  if (parsed.className == expected.className) return true
  val expectedShort = expected.shortClassName
  val parsedShort = parsed.shortClassName
  if (expectedShort.isNotEmpty() && parsedShort == expectedShort) return true
  if (parsed.className.endsWith(expectedShort)) return true
  if (expected.className.endsWith(parsedShort)) return true
  return false
}

fun isComponentListed(flatList: String?, expected: ComponentName): Boolean {
  if (flatList.isNullOrBlank()) return false
  return flatList.split(':').any { piece ->
    val parsed = ComponentName.unflattenFromString(piece.trim()) ?: return@any false
    componentNamesMatch(parsed, expected)
  }
}
