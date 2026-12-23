package org.json

/** Flat command objects only: the engine's own commands, written by the test. */
class JSONException(message: String) : Exception(message)
class JSONObject(text: String = "{}") {
  private val values = Regex("\"(\\w+)\":(?:\"([^\"]*)\"|(-?\\w+))").findAll(text).associate { it.groupValues[1] to it.groupValues[2].ifEmpty { it.groupValues[3] } }.toMutableMap()
  fun put(key: String, value: Any?): JSONObject { values[key] = value.toString(); return this }
  fun has(key: String) = key in values
  fun optString(key: String) = values[key] ?: ""
  fun optLong(key: String, fallback: Long = 0) = values[key]?.toLongOrNull() ?: fallback
  fun optBoolean(key: String, fallback: Boolean = false) = values[key]?.toBooleanStrictOrNull() ?: fallback
}
