package expo.modules.livespeech

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList
import java.io.ByteArrayOutputStream

// A session call that C8 rejects with a code: "not_foreground" or "session_failed".
class ListenSessionException(val code: String, cause: Throwable? = null) : RuntimeException(code, cause)

// The playback queue and session: renders each line to PCM with the VoiceCatalog's engine, writes it to the PcmSink on
// one playback thread, and keeps the media session (Now Playing, Pause, Jump to live). Owned by the Android playback
// task. It never builds an AudioTrack or reads a route; that is AudioRoutes behind PcmSink.
//
// Threads: every public call is made on the main thread (LiveSpeechModule dispatches through ListenEntryPoints); the playback thread owns PcmSink.open/write/drain. Events go
// out through `emit` on the main thread.
class ListenPlayback(
  private val sink: PcmSink,
  private val catalog: VoiceCatalog,
  private val emit: (event: String, payload: Map<String, Any?>) -> Unit,
  private val contextProvider: () -> Context? = { null },
) : ListenControls {
  private val main = Handler(Looper.getMainLooper())
  private var player: ListenPlayer? = null
  private var session: MediaSession? = null
  private var artwork: ByteArray? = null
  private var title = ""
  private var artist = ""

  // The renderer needs the app's cache folder, which only the context knows.
  private val renderer =
    object : LineRenderer {
      private val real by lazy { TtsRenderer(catalog, requireContext().cacheDir) }

      override fun token(): Long =
        try {
          real.token()
        } catch (e: IllegalStateException) {
          0L
        }

      override fun render(line: QueuedLine, token: Long): RenderResult =
        try {
          real.render(line, token)
        } catch (e: IllegalStateException) {
          RenderResult.Failed("voice_unavailable")
        }

      override fun stop() = real.stop()
    }

  private val core =
    PlaybackCore(
      sink = sink,
      renderer = renderer,
      emit = emit,
      post = { task -> main.post(task) },
      scheduler = { delayMs, task ->
        val runnable = Runnable { task() }
        main.postDelayed(runnable, delayMs)
        ({ main.removeCallbacks(runnable) })
      },
      onPlayingChanged = { value -> player?.setPlaying(value) },
      onTeardown = ::releaseSession,
    )

  val active: Boolean get() = core.active

  fun destroy() = core.destroy()

  // Rejects with "not_foreground" or "session_failed". Foreground only.
  override fun startSession(title: String, artist: String) {
    if (core.active) {
      updateNowPlaying(title, artist)
      return
    }
    val context = contextProvider() ?: throw ListenSessionException("session_failed")
    if (!inForeground()) throw ListenSessionException("not_foreground")
    try {
      this.title = title
      this.artist = artist
      artwork = appIcon(context)
      val newPlayer = ListenPlayer(Looper.getMainLooper(), ::onRemotePlayWhenReady)
      newPlayer.setNowPlaying(title, artist, artwork)
      val newSession =
        MediaSession.Builder(context, newPlayer)
          .setId("listen")
          .setCallback(JumpToLiveButton.callback { jumpToLive() })
          .setCustomLayout(ImmutableList.of(JumpToLiveButton.button()))
          .build()
      player = newPlayer
      session = newSession
      ListenSessionHolder.session = newSession
      val intent = Intent(context, ListenService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    } catch (e: Exception) {
      releaseSession()
      throw ListenSessionException("session_failed", e)
    }
    core.begin()
  }

  override fun updateNowPlaying(title: String?, artist: String?) {
    if (!core.active) return
    // An absent field keeps its value.
    this.title = title ?: this.title
    this.artist = artist ?: this.artist
    player?.setNowPlaying(this.title, this.artist, artwork)
  }

  override fun enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Boolean) =
    core.enqueue(QueuedLine(id, text, locale, voiceId, rate), replaceQueued)

  // Stops the current line, drops the queue, then emits remoteCommand { command: "jumpToLive" }.
  override fun jumpToLive() = core.jumpToLive()

  override fun pause() = core.setPlaying(false)

  override fun resume() = core.setPlaying(true)

  override fun endSession() {
    core.end()
  }

  // Outside a session: renders the line and plays it on the current route.
  override fun previewVoice(voiceId: String, locale: String, text: String) =
    core.preview(QueuedLine("preview", text, locale, voiceId, 1.0))

  // Before a session: unavailable. During one: whatever the sink answers.
  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = core.setPlaysOn(choice)

  // The routing task's route-change callback calls this when headphones come out (D46).
  fun headphonesOut(output: String, outputsLeft: List<AudioOutputDto>) = core.headphonesOut(output, outputsLeft)

  // A tap on the lock screen or notification: do it, then tell JS.
  private fun onRemotePlayWhenReady(value: Boolean) {
    core.setPlaying(value)
    emit("remoteCommand", mapOf("command" to if (value) "play" else "pause"))
  }

  private fun releaseSession() {
    ListenSessionHolder.session = null
    session?.release()
    player?.release()
    session = null
    player = null
    contextProvider()?.let { it.stopService(Intent(it, ListenService::class.java)) }
  }

  private fun requireContext(): Context = contextProvider() ?: throw IllegalStateException("no context")

  private fun inForeground(): Boolean {
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  // The app icon, for the notification and lock screen (V2 shows no per-slide artwork).
  private fun appIcon(context: Context): ByteArray? {
    val size = 256
    return try {
      val drawable = context.packageManager.getApplicationIcon(context.packageName)
      val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      drawable.setBounds(0, 0, size, size)
      drawable.draw(Canvas(bitmap))
      ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    } catch (e: Exception) {
      null
    }
  }
}
