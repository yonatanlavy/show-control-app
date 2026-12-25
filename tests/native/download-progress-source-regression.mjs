/* Runs the Android download list's own update() against a list that only counts how often it is written to the phone.
 * This is not an Android build. The iPhone's side is only read, below.
 *
 *   node tests/native/download-progress-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndRun, root } from './support/kotlin-run.mjs';

const source = fs.readFileSync(path.join(root, 'modules/show-downloads/android/src/main/java/app/showcontrol/downloads/DownloadRuntime.kt'), 'utf8').replaceAll('\r\n', '\n');
const update = /  @Synchronized private fun update\([\s\S]*?\n  \}\n/.exec(source)?.[0];
assert.ok(update, 'The update method moved; review this harness');
const iphone = fs.readFileSync(path.join(root, 'modules/show-downloads/ios/ShowDownloadsModule.swift'), 'utf8');
const progress = iphone.slice(iphone.indexOf('didWriteData bytesWritten'), iphone.indexOf('didFinishDownloadingTo location'));
assert.ok(progress.includes('records[i]["percent"] ='), 'The iPhone progress moved; review this harness');
assert.ok(!progress.includes('save()'), 'The iPhone writes its list at every step of the progress');
compileAndRun({
  name: 'download-progress', main: 'app.showcontrol.downloads.DownloadProgressKt', files: [],
  written: { 'DownloadProgress.kt': `package app.showcontrol.downloads
class Context
class JSONObject {
  companion object { val NULL = Any() }
  private val values = mutableMapOf<String, Any?>()
  fun opt(key: String) = values[key]; fun optString(key: String) = values[key] as? String ?: ""; fun put(key: String, value: Any?) = apply { values[key] = value }
}
class DownloadList {
  val records = linkedMapOf("song" to JSONObject().put("stage", "queued")); var written = 0
  private fun save(context: Context) { written += 1 }
  fun report(stage: String, percent: Double? = null, error: String? = null) = update(Context(), "song", stage, percent, error)
${update}}
fun main() {
  val list = DownloadList(); val song = list.records.getValue("song"); list.report("resolving")
  repeat(1_000) { list.report("downloading", it / 10.0) }
  println("writes for one song with 1000 progress lines: \${list.written}")
  check(song.opt("percent") == 99.9) { "The screen reads the newest progress" }; check(list.written == 2) { "The whole list was written \${list.written} times" }
  list.report("extracting"); list.report("ready", 100.0); check(list.written == 4) { "Every new step is kept" }
  list.report("ready", 100.0, "DOWNLOAD_STORAGE"); check(list.written == 5 && song.opt("errorCode") == "DOWNLOAD_STORAGE") { "and so is a failure" }
  println("PASS download progress: written once for each step, not for every line")
}
` },
});
