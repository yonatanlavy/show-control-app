package org.json

/** Enough JSON for the player's events and a voice rule. */
class JSONArray(internal val items: List<Any?>) {
  fun length() = items.size; fun getString(index: Int) = items[index].toString()
  @Suppress("UNCHECKED_CAST") fun getJSONObject(index: Int) = JSONObject(items[index] as Map<String, Any?>)
}
class JSONObject(source: Map<String, Any?>) {
  private val values = source.toMutableMap()
  @Suppress("UNCHECKED_CAST") constructor(text: String) : this(Reader(text).read() as Map<String, Any?>)
  fun put(key: String, value: Any?): JSONObject { values[key] = value; return this }
  fun has(key: String) = key in values
  fun optString(key: String, fallback: String = "") = values[key]?.toString() ?: fallback
  fun getString(key: String) = values.getValue(key).toString()
  fun optBoolean(key: String) = values[key].toString() == "true"
  fun optLong(key: String, fallback: Long = 0) = values[key]?.toString()?.toLongOrNull() ?: fallback
  @Suppress("UNCHECKED_CAST") fun getJSONObject(key: String) = JSONObject(values.getValue(key) as Map<String, Any?>)
  fun optJSONArray(key: String) = (values[key] as? List<*>)?.let(::JSONArray)
  @Suppress("UNCHECKED_CAST") fun optJSONObject(key: String) = (values[key] as? Map<*, *>)?.let { JSONObject(it as Map<String, Any?>) }
  fun getJSONArray(key: String) = checkNotNull(optJSONArray(key))
  override fun toString() = write(values)
  private fun write(value: Any?): String = when (value) {
    is Map<*, *> -> value.entries.joinToString(",", "{", "}") { "\"${it.key}\":${write(it.value)}" }
    is List<*> -> value.joinToString(",", "[", "]") { write(it) }
    is String -> "\"$value\""
    else -> value.toString()
  }
}
private class Reader(private val text: String) {
  private var at = 0
  private fun next(): Char { while (text[at].isWhitespace() || text[at] in ",:") at++; return text[at] }
  fun read(): Any? = when (next()) {
    '{' -> linkedMapOf<String, Any?>().also { at++; while (next() != '}') { val key = read() as String; it[key] = read() }; at++ }
    '[' -> mutableListOf<Any?>().also { at++; while (next() != ']') it += read(); at++ }
    '"' -> text.substring(at + 1, text.indexOf('"', at + 1)).also { at += it.length + 2 }
    else -> { val from = at; while (at < text.length && text[at] !in ",]}") at++; text.substring(from, at).let { it.toLongOrNull() ?: it } }
  }
}
