package app.showcontrol.audio

import android.app.AlarmManager
import android.app.AutomaticZenRule
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.service.notification.Condition
import android.service.notification.ZenPolicy
import androidx.annotation.RequiresApi

/**
 * Silences calls, messages and alarms only while a performance is prepared.
 *
 * The app owns one automatic Do Not Disturb rule and switches only that rule.
 * The performer's own Do Not Disturb choices are never read, replaced or
 * restored, so leaving the show cannot lose them. Android keeps a rule on after
 * its app dies; the persisted marker, the watchdog alarm, the boot/update
 * receiver and the next app start each release an abandoned one.
 *
 * Every failure is quiet: missing access or an unsupported device never blocks
 * preparation, playback or a stop.
 */
internal object ShowQuietMode {
  private const val PREFERENCES = "show_control_quiet_mode"
  private const val ACTIVE = "active"
  private const val WATCHDOG_INTERVAL_MS = 15 * 60_000L
  private const val MEDIA_CHECK_MS = 400L
  private const val MEDIA_CHECK_STEP_MS = 40L
  internal const val ACTION_WATCHDOG = "app.showcontrol.audio.QUIET_MODE_WATCHDOG"
  private val lock = Any()

  private fun notifications(context: Context) = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
  private fun preferences(context: Context) = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
  private fun conditionId(context: Context): Uri = Uri.Builder().scheme(Condition.SCHEME).authority(context.packageName).appendPath("show").build()
  private fun accessGranted(manager: NotificationManager?): Boolean = runCatching { manager?.isNotificationPolicyAccessGranted }.getOrNull() == true

  /** Called by the prepared owner's command thread after audio is admitted and
   * before Ready is announced, while the show is still silent. */
  fun activate(context: Context, wanted: Boolean) {
    if (!wanted) { deactivate(context); return }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    synchronized(lock) {
      val manager = notifications(context) ?: return
      if (!accessGranted(manager)) return
      try {
        val rule = findOrCreateRule(context, manager) ?: return
        // Without a durable marker nothing could release the rule after a crash, so stay off.
        if (!setMarker(context, true)) return
        scheduleWatchdog(context)
        manager.setAutomaticZenRuleState(rule, condition(context, true))
        // This policy explicitly allows media. If a device mutes it anyway,
        // sound matters more than silence from other apps: step back at once.
        if (becomesMuted(context, expected = true)) {
          manager.setAutomaticZenRuleState(rule, condition(context, false))
          clear(context)
          becomesMuted(context, expected = false)
        }
      } catch (_: Exception) { release(context) }
    }
  }

  fun deactivate(context: Context) = synchronized(lock) { if (isMarked(context)) release(context) }

  /** A marker without an armed owner in this process belongs to a dead one. */
  fun releaseAbandoned(context: Context) = synchronized(lock) {
    if (isMarked(context) && !NativeRemoteCoordinator.isArmed()) release(context)
  }

  fun onWatchdog(context: Context) = synchronized(lock) {
    if (!isMarked(context)) return@synchronized
    if (NativeRemoteCoordinator.isArmed()) scheduleWatchdog(context) else release(context)
  }

  fun status(context: Context): Map<String, Any?> {
    val supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    val manager = notifications(context)
    val granted = accessGranted(manager)
    val ruleEnabled = if (supported && granted && manager != null) ruleEnabled(context, manager) else null
    return mapOf("platform" to "android", "supported" to supported, "accessGranted" to granted,
      "ruleEnabled" to ruleEnabled, "active" to (supported && granted && isMarked(context)))
  }

  @RequiresApi(Build.VERSION_CODES.Q)
  private fun ruleEnabled(context: Context, manager: NotificationManager): Boolean? =
    runCatching { findRule(context, manager)?.value?.isEnabled }.getOrNull()

  @RequiresApi(Build.VERSION_CODES.Q)
  private fun findRule(context: Context, manager: NotificationManager): Map.Entry<String, AutomaticZenRule>? =
    manager.automaticZenRules.entries.firstOrNull { it.value.conditionId == conditionId(context) }

  /** The performer may disable or customize this rule in Android settings,
   * for example to let one person through. Never undo that choice. */
  @RequiresApi(Build.VERSION_CODES.Q)
  private fun findOrCreateRule(context: Context, manager: NotificationManager): String? {
    findRule(context, manager)?.let { return if (it.value.isEnabled) it.key else null }
    val activity = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return null
    val policy = ZenPolicy.Builder().disallowAllSounds().allowMedia(true)
      // Missed calls stay visible in the shade afterwards; nothing may cover GO.
      .showFullScreenIntent(false).showPeeking(false).showLights(false).showInAmbientDisplay(false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) policy.allowPriorityChannels(false)
    return manager.addAutomaticZenRule(AutomaticZenRule(
      context.applicationInfo.loadLabel(context.packageManager).toString(), null, activity, conditionId(context),
      policy.build(), NotificationManager.INTERRUPTION_FILTER_PRIORITY, true,
    ))
  }

  @RequiresApi(Build.VERSION_CODES.Q)
  private fun condition(context: Context, active: Boolean): Condition {
    val state = if (active) Condition.STATE_TRUE else Condition.STATE_FALSE
    // Preparing and leaving a show are the performer's own actions.
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) Condition(conditionId(context), "", state, Condition.SOURCE_USER_ACTION)
    else Condition(conditionId(context), "", state)
  }

  private fun becomesMuted(context: Context, expected: Boolean): Boolean {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
    val deadline = SystemClock.elapsedRealtime() + MEDIA_CHECK_MS
    while (SystemClock.elapsedRealtime() < deadline) {
      if (runCatching { audio.isStreamMute(AudioManager.STREAM_MUSIC) }.getOrDefault(false) == expected) return expected
      SystemClock.sleep(MEDIA_CHECK_STEP_MS)
    }
    return !expected
  }

  private fun release(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val released = try {
        notifications(context)?.let { manager -> findRule(context, manager)?.let { manager.setAutomaticZenRuleState(it.key, condition(context, false)) } }
        true
      } catch (_: SecurityException) {
        // Android deletes the rule itself when the performer revokes access.
        true
      } catch (_: Exception) { false }
      // A failed switch keeps the marker and the watchdog, so a later check tries again.
      if (!released) { scheduleWatchdog(context); return }
    }
    clear(context)
  }

  private fun clear(context: Context) {
    setMarker(context, false)
    runCatching { alarms(context)?.cancel(watchdogIntent(context)) }
  }

  private fun isMarked(context: Context): Boolean = preferences(context).getBoolean(ACTIVE, false)
  /** Durable before the rule turns on, so an immediate crash is still repairable. */
  private fun setMarker(context: Context, active: Boolean): Boolean = preferences(context).edit().putBoolean(ACTIVE, active).commit()

  private fun alarms(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
  private fun watchdogIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(context, 0,
    Intent(context, QuietModeReceiver::class.java).setAction(ACTION_WATCHDOG), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun scheduleWatchdog(context: Context) {
    runCatching { alarms(context)?.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + WATCHDOG_INTERVAL_MS, watchdogIntent(context)) }
  }
}

/** Not exported. Only releases this app's own abandoned rule; never starts audio or the interface. */
class QuietModeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    when (intent?.action) {
      ShowQuietMode.ACTION_WATCHDOG -> ShowQuietMode.onWatchdog(context.applicationContext)
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> ShowQuietMode.releaseAbandoned(context.applicationContext)
    }
  }
}
