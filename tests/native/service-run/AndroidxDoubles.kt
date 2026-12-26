// Doubles for the few androidx, Media3 and Guava types the player service uses. The runner splits this file at
// each package line. ExoPlayer is the only one that does anything: it plays silence on the test's own clock and
// sends it through the service's real gain envelope, so a fade ends exactly when that envelope says so.
package androidx.annotation
annotation class StringRes
@Target(AnnotationTarget.CLASS, AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY, AnnotationTarget.FILE) annotation class RequiresApi(val value: Int)
@Target(AnnotationTarget.CLASS, AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY, AnnotationTarget.FILE) annotation class OptIn(vararg val markerClass: kotlin.reflect.KClass<out Annotation>)

package androidx.core.net
import android.net.Uri
fun String.toUri(): Uri = Uri.parse(this)

package androidx.core.content
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import java.util.concurrent.Executor
object ContextCompat {
  const val RECEIVER_NOT_EXPORTED = 4
  fun registerReceiver(context: Context, receiver: BroadcastReceiver?, filter: IntentFilter, flags: Int): Intent? = null
  fun getMainExecutor(context: Context): Executor = Executor { it.run() }
  fun checkSelfPermission(context: Context, permission: String) = 0
}

package androidx.core.app
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
object ServiceCompat { const val STOP_FOREGROUND_REMOVE = 1; fun stopForeground(service: Service, flags: Int) = Unit }
class NotificationManagerCompat private constructor() {
  fun areNotificationsEnabled() = true
  companion object { fun from(context: Context) = NotificationManagerCompat() }
}
open class NotificationCompat {
  abstract class Style
  class BigTextStyle : Style() { fun bigText(text: CharSequence?) = this }
  class Builder(context: Context, channel: String) {
    fun setSmallIcon(icon: Int) = this; fun setContentTitle(title: CharSequence?) = this; fun setContentText(text: CharSequence?) = this
    fun setContentIntent(intent: PendingIntent?) = this; fun setSilent(value: Boolean) = this; fun setOnlyAlertOnce(value: Boolean) = this
    fun setOngoing(value: Boolean) = this; fun setForegroundServiceBehavior(value: Int) = this; fun setShowWhen(value: Boolean) = this
    fun setCategory(value: String?) = this; fun setVisibility(value: Int) = this; fun setStyle(style: Style?) = this
    fun addAction(icon: Int, title: CharSequence?, intent: PendingIntent?) = this
    fun build(): Notification = Notification()
  }
  companion object { const val FOREGROUND_SERVICE_IMMEDIATE = 1; const val CATEGORY_TRANSPORT = "transport"; const val VISIBILITY_PUBLIC = 1 }
}

package androidx.media3.common.util
@Retention(AnnotationRetention.BINARY) annotation class UnstableApi

package androidx.media3.common
import android.net.Uri
object C { const val USAGE_MEDIA = 1; const val AUDIO_CONTENT_TYPE_MUSIC = 2; const val WAKE_MODE_LOCAL = 1; const val ENCODING_PCM_16BIT = 2 }
class AudioAttributes private constructor() { class Builder { fun setUsage(value: Int) = this; fun setContentType(value: Int) = this; fun build() = AudioAttributes() } }
class PlaybackParameters(@JvmField val speed: Float, @JvmField val pitch: Float)
class PlaybackException(message: String) : Exception(message)
class MediaMetadata private constructor() { class Builder { fun setTitle(value: CharSequence?) = this; fun setArtist(value: CharSequence?) = this; fun setSubtitle(value: CharSequence?) = this; fun build() = MediaMetadata() } }
class MediaItem private constructor(@JvmField val mediaId: String, @JvmField val uri: Uri?, @JvmField val clippingConfiguration: ClippingConfiguration) {
  class ClippingConfiguration private constructor(@JvmField val startPositionMs: Long, @JvmField val endPositionMs: Long?) {
    class Builder { private var start = 0L; private var end: Long? = null
      fun setStartPositionMs(value: Long) = apply { start = value }; fun setEndPositionMs(value: Long) = apply { end = value }; fun build() = ClippingConfiguration(start, end) }
  }
  class Builder { private var id = ""; private var uri: Uri? = null; private var clip = ClippingConfiguration.Builder().build()
    fun setMediaId(value: String) = apply { id = value }; fun setUri(value: Uri?) = apply { uri = value }
    fun setClippingConfiguration(value: ClippingConfiguration) = apply { clip = value }; fun setMediaMetadata(value: MediaMetadata) = this; fun build() = MediaItem(id, uri, clip) }
}
interface Player {
  interface Listener { fun onIsPlayingChanged(isPlaying: Boolean) = Unit; fun onPlaybackStateChanged(playbackState: Int) = Unit; fun onPlayerError(error: PlaybackException) = Unit; fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) = Unit }
  class Commands private constructor() { class Builder { fun addAll(vararg commands: Int) = this; fun add(command: Int) = this; fun build() = Commands() } }
  companion object {
    const val STATE_IDLE = 1; const val STATE_BUFFERING = 2; const val STATE_READY = 3; const val STATE_ENDED = 4
    const val REPEAT_MODE_OFF = 0; const val REPEAT_MODE_ONE = 1; const val MEDIA_ITEM_TRANSITION_REASON_REPEAT = 0; const val PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST = 1
    const val COMMAND_PLAY_PAUSE = 1; const val COMMAND_STOP = 3; const val COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM = 6; const val COMMAND_SEEK_TO_PREVIOUS = 7
    const val COMMAND_SEEK_TO_NEXT_MEDIA_ITEM = 8; const val COMMAND_SEEK_TO_NEXT = 9; const val COMMAND_GET_CURRENT_MEDIA_ITEM = 16; const val COMMAND_GET_TIMELINE = 17
    const val COMMAND_GET_METADATA = 18; const val COMMAND_GET_AUDIO_ATTRIBUTES = 21
  }
}
abstract class SimpleBasePlayer(looper: android.os.Looper) : Player {
  fun interface PositionSupplier { fun get(): Long; companion object { @JvmField val ZERO = PositionSupplier { 0 } } }
  class MediaItemData private constructor() { class Builder(uid: Any) { fun setMediaItem(item: MediaItem) = this; fun setIsSeekable(value: Boolean) = this; fun setDurationUs(value: Long) = this; fun build() = MediaItemData() } }
  class State private constructor() { class Builder { fun setAvailableCommands(value: Player.Commands) = this; fun setPlaylist(value: List<MediaItemData>) = this; fun setCurrentMediaItemIndex(value: Int) = this
    fun setPlaybackState(value: Int) = this; fun setPlayWhenReady(value: Boolean, reason: Int) = this; fun setPlaybackParameters(value: PlaybackParameters) = this; fun setRepeatMode(value: Int) = this
    fun setContentPositionMs(value: PositionSupplier) = this; fun setContentPositionMs(value: Long) = this; fun build() = State() } }
  protected abstract fun getState(): State
  protected fun invalidateState() { getState() }
  protected open fun handleSetPlayWhenReady(playWhenReady: Boolean): com.google.common.util.concurrent.ListenableFuture<*> = error("unused")
  protected open fun handleStop(): com.google.common.util.concurrent.ListenableFuture<*> = error("unused")
  protected open fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): com.google.common.util.concurrent.ListenableFuture<*> = error("unused")
}

package androidx.media3.common.audio
import java.nio.ByteBuffer
interface AudioProcessor {
  class AudioFormat(@JvmField val sampleRate: Int, @JvmField val channelCount: Int, @JvmField val encoding: Int)
  class UnhandledAudioFormatException(format: AudioFormat) : Exception("Unhandled $format")
  fun configure(inputAudioFormat: AudioFormat): AudioFormat; fun queueInput(inputBuffer: ByteBuffer); val output: ByteBuffer; fun flush(); fun reset()
}
abstract class BaseAudioProcessor : AudioProcessor {
  protected var inputAudioFormat = AudioProcessor.AudioFormat(-1, -1, -1)
  private var buffer = ByteBuffer.allocate(0)
  final override fun configure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat { this.inputAudioFormat = inputAudioFormat; return onConfigure(inputAudioFormat) }
  final override val output: ByteBuffer get() = buffer.also { buffer = ByteBuffer.allocate(0) }
  final override fun flush() = onFlush()
  final override fun reset() { flush(); onReset() }
  protected fun replaceOutputBuffer(count: Int): ByteBuffer { buffer = ByteBuffer.allocate(count); return buffer }
  protected open fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat) = inputAudioFormat
  protected open fun onFlush() = Unit
  protected open fun onReset() = Unit
}

package androidx.media3.exoplayer.audio
import android.content.Context
import androidx.media3.common.audio.AudioProcessor
interface AudioSink
class DefaultAudioSink private constructor(val processors: Array<out AudioProcessor>) : AudioSink {
  class Builder(context: Context?) { private var processors: Array<out AudioProcessor> = emptyArray()
    fun setEnableFloatOutput(value: Boolean) = this; fun setAudioProcessors(value: Array<out AudioProcessor>) = apply { processors = value }; fun build() = DefaultAudioSink(processors) }
}

package androidx.media3.exoplayer.source
interface MediaSource
class SilenceMediaSource : MediaSource { class Factory { fun setDurationUs(value: Long) = this; fun createMediaSource() = SilenceMediaSource() } }

package androidx.media3.exoplayer
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.source.MediaSource
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
open class DefaultRenderersFactory(private val context: Context) {
  protected open fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioOutputPlaybackParams: Boolean): AudioSink? = null
  internal fun processors(): List<AudioProcessor> = (buildAudioSink(context, false, false) as? DefaultAudioSink)?.processors?.toList().orEmpty()
}
/** A file name such as song-60000.mp3 says how long the recording is. */
class ExoPlayer private constructor(looper: Looper, private val processors: List<AudioProcessor>) : Player {
  class Builder(private val context: Context, private val renderers: DefaultRenderersFactory = DefaultRenderersFactory(context)) { private var looper: Looper? = null
    fun setLooper(value: Looper) = apply { looper = value }; fun setAudioAttributes(value: AudioAttributes, focus: Boolean) = this; fun setHandleAudioBecomingNoisy(value: Boolean) = this; fun setWakeMode(value: Int) = this
    fun build() = ExoPlayer(requireNotNull(looper), renderers.processors()) }
  private val handler = Handler(looper); private val listeners = mutableListOf<Player.Listener>()
  private var item: MediaItem? = null; private var prepared = false; private var ready = false; private var wanted = false; private var released = false; private var announced = false; private var ended = false
  private var position = 0.0
  var repeatMode = Player.REPEAT_MODE_OFF; var volume = 1f; var playbackParameters = PlaybackParameters(1f, 1f)
  /** The loudest sample of the last step, 0 to 1. */
  var level = 0f; private set
  val cueId: String get() = item?.mediaId.orEmpty()
  val duration: Long get() { val current = item ?: return 1_000L; val source = Regex("-(\\d+)\\.").find(current.uri.toString())?.groupValues?.get(1)?.toLong() ?: 60_000L
    return (current.clippingConfiguration.endPositionMs ?: source) - current.clippingConfiguration.startPositionMs }
  val currentPosition: Long get() = position.toLong()
  val playbackState: Int get() = if (ended) Player.STATE_ENDED else if (ready) Player.STATE_READY else if (prepared) Player.STATE_BUFFERING else Player.STATE_IDLE
  val isPlaying: Boolean get() = ready && wanted && !released && !ended
  fun addListener(listener: Player.Listener) { listeners += listener }
  fun setMediaItem(value: MediaItem) { item = value }
  fun setMediaSource(value: MediaSource) = Unit
  fun prepare() { log += "prepare ${cueId} @${SystemClock.elapsedRealtime()}"; prepared = true
    handler.postDelayed({ if (!released) { processors.forEach { it.configure(AudioProcessor.AudioFormat(RATE, 1, C.ENCODING_PCM_16BIT)) }; ready = true; live += this; listeners.toList().forEach { it.onPlaybackStateChanged(Player.STATE_READY) }; announce() } }, PREPARE_MS) }
  fun play() { log += "play ${cueId} @${SystemClock.elapsedRealtime()}"; wanted = true; announce() }
  fun pause() { wanted = false; announce() }
  fun stop() { wanted = false; ready = false; live -= this }
  fun release() { log += "release ${cueId} @${SystemClock.elapsedRealtime()}"; released = true; stop(); processors.forEach(AudioProcessor::reset) }
  fun seekTo(positionMs: Long) { position = positionMs.toDouble() }
  private fun announce() { if (announced == isPlaying) return; announced = isPlaying; handler.post { if (!released) listeners.toList().forEach { it.onIsPlayingChanged(isPlaying) } } }
  private fun step(ms: Long) {
    if (item == null || !isPlaying || hanging) { level = 0f; return }
    var left = ms * playbackParameters.speed.toDouble(); level = 0f
    while (left > 0 && isPlaying) {
      val now = minOf(left, duration - position).coerceAtLeast(0.0); render(now); position += now; left -= now
      if (position < duration) continue
      if (repeatMode == Player.REPEAT_MODE_ONE) { position = 0.0; listeners.toList().forEach { it.onMediaItemTransition(item, Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) } }
      else { ended = true; handler.post { if (!released) listeners.toList().forEach { it.onPlaybackStateChanged(Player.STATE_ENDED) } } }
    }
  }
  private fun render(sourceMs: Double) {
    val frames = (sourceMs * RATE / 1000).toInt(); if (frames <= 0) return
    var buffer = ByteBuffer.allocateDirect(frames * 2).order(ByteOrder.nativeOrder()); repeat(frames) { buffer.putShort(FULL) }; buffer.flip()
    processors.forEach { it.queueInput(buffer); buffer = it.output.order(ByteOrder.nativeOrder()) }
    while (buffer.remaining() >= 2) level = maxOf(level, abs(buffer.short.toInt()) / FULL.toFloat())
  }
  companion object {
    private const val RATE = 8000; private const val FULL: Short = 8000
    /** How long a song takes to become ready. */
    var PREPARE_MS = 20L; val log = mutableListOf<String>()
    /** The phone's sound output takes nothing any more and reports no error. The player goes on saying that it plays. */
    var hanging = false
    internal val live = linkedSetOf<ExoPlayer>()
    fun advance(ms: Long) { live.toList().forEach { it.step(ms) } }
    /** What is really coming out, by song. */
    fun audible(): Map<String, Float> = live.filter { it.item != null && it.level > 0f }.associate { it.cueId to it.level }
    fun fail(cueId: String) { live.first { it.cueId == cueId }.let { player -> player.handler.post { player.listeners.toList().forEach { it.onPlayerError(PlaybackException("Synthetic")) } } } }
  }
}

package androidx.media3.session
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.media3.common.Player
class SessionCommands private constructor() { companion object { @JvmField val EMPTY = SessionCommands() } }
class MediaSession private constructor(val player: Player) {
  class ControllerInfo { val isTrusted = true; val packageName = "app.showcontrol" }
  class ConnectionResult private constructor() {
    class AcceptedResultBuilder(session: MediaSession) { fun setAvailableSessionCommands(value: SessionCommands) = this; fun build() = ConnectionResult() }
    companion object { fun reject() = ConnectionResult() }
  }
  interface Callback { fun onConnect(session: MediaSession, controller: ControllerInfo): ConnectionResult = ConnectionResult.reject(); fun onMediaButtonEvent(session: MediaSession, controllerInfo: ControllerInfo, intent: Intent) = false }
  class Builder(context: Context, private val player: Player) { fun setCallback(value: Callback) = this; fun setSessionActivity(value: PendingIntent) = this; fun build() = MediaSession(player) }
  fun release() = Unit
}
abstract class MediaSessionService : android.app.Service() {
  fun addSession(session: MediaSession) = Unit
  fun setShowNotificationForIdlePlayer(value: Int) = Unit
  abstract fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession?
  open fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) = Unit
  override fun onBind(intent: Intent?): android.os.IBinder? = null
  companion object { const val SHOW_NOTIFICATION_FOR_IDLE_PLAYER_ALWAYS = 1 }
}
class DefaultMediaNotificationProvider { companion object { const val DEFAULT_CHANNEL_ID = "default_channel_id"; const val DEFAULT_NOTIFICATION_ID = 1001 } }
class MediaStyleNotificationHelper { class MediaStyle(session: MediaSession) : androidx.core.app.NotificationCompat.Style() { fun setShowActionsInCompactView(vararg actions: Int) = this } }
class R { class string { companion object { const val media3_controls_pause_description = 1 } } }

package com.google.common.util.concurrent
interface ListenableFuture<T>
object Futures { fun immediateVoidFuture(): ListenableFuture<Void> = object : ListenableFuture<Void> {} }
