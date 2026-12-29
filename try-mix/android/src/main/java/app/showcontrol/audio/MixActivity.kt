package app.showcontrol.audio

import android.app.Activity
import android.os.Bundle
import android.util.Log
import java.io.File
import org.json.JSONArray

private var begun = false

class MixActivity : Activity() {
  override fun onCreate(state: Bundle?) { super.onCreate(state); if (begun) return; begun = true; Thread { try { run() } catch (error: Throwable) { Log.e("MIXTRY", "BROKEN", error) } }.start() }
  private fun run() {
    val sounds = File(filesDir, "sounds").apply { mkdirs() }; val out = File(filesDir, "out").apply { deleteRecursively(); mkdirs() }; val log = StringBuilder()
    val names = requireNotNull(assets.list("sounds")); names.forEach { name -> assets.open("sounds/$name").use { input -> File(sounds, name).outputStream().use(input::copyTo) } }
    var text = assets.open("cases.json").bufferedReader().readText(); names.forEach { text = text.replace("{$it}", File(sounds, it).toURI().toString().replace("file:/", "file:///")) }
    val cases = JSONArray(text); fun one(index: Int) = cases.getJSONObject(index)
    MixRenderer.release(this)
    for (index in 0 until cases.length()) {
      val name = one(index).getString("name"); val request = one(index).getJSONObject("request"); if (name == "long") MixRenderer.release(this)
      request.put("jobId", name).put("outputUri", "file://${File(out, "$name.wav").path}")
      val began = System.nanoTime(); val made = MixRenderer.render(this, request.toString()); log.append("$name: ${(System.nanoTime() - began) / 1_000_000} ms, $made\n"); Log.i("MIXTRY", name)
      if (name == "long") { val hashed = System.nanoTime(); AudioFileTools.hash(this, "file://${File(out, "long.wav").path}"); log.append("checksum of it: ${(System.nanoTime() - hashed) / 1_000_000} ms; probe ${AudioFileTools.probe(this, "file://${File(out, "long.wav").path}")}\n") }
    }
    MixRenderer.release(this); val gone = File(out, "gone.wav"); val request = (0 until cases.length()).map(::one).first { it.getString("name") == "long" }.getJSONObject("request").put("jobId", "gone").put("outputUri", "file://${gone.path}")
    Thread { Thread.sleep(200); MixRenderer.cancel("gone") }.start(); val began = System.nanoTime(); val stopped = runCatching { MixRenderer.render(this, request.toString()) }
    log.append("${if (stopped.isSuccess) "FAIL " else ""}cancel: ${stopped.exceptionOrNull()} after ${(System.nanoTime() - began) / 1_000_000} ms, file left: ${gone.exists()}\n")
    File(out, "log.txt").writeText(log.toString()); Log.i("MIXTRY", "FINISHED")
  }
}
