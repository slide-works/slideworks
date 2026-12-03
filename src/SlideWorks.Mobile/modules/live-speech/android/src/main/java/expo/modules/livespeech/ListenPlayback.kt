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
import java.io.FileInputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// A session call that C8 rejects with a code: "not_foreground" or "session_failed".
class ListenSessionException(val code: String, cause: Throwable? = null) : RuntimeException(code, cause)

// The playback queue and session: renders each line to PCM with the VoiceCatalog's engine, writes it to the PcmSink on
// one playback thread, and keeps the media session (Now Playing, Pause, Jump to live). Owned by the Android playback
// task. It never builds an AudioTrack or reads a route; that is AudioRoutes behind PcmSink.
//
// Threads: every public call is made on the main thread; the playback thread owns PcmSink.open/write/drain. Events go
// out through `emit` on the main thread.
class ListenPlayback(
  private val sink: PcmSink,
  private val catalog: VoiceCatalog,
  private val emit: (event: String, payload: Map<String, Any?>) -> Unit,
  private val contextProvider: () -> Context? = { null },
) {
  private val main = Handler(Looper.getMainLooper())
  private val renderer = lazy { TtsRenderer(catalog, requireContext().cacheDir) }
  private val queue = LineQueue(emit = ::emitOnMain, stopCurrent = ::stopCurrent)
  private val pauseTimer =
    PauseTimer(
      scheduler = { delayMs, task ->
        val runnable = Runnable { task() }
        main.postDelayed(runnable, delayMs)
        ({ main.removeCallbacks(runnable) })
      },
      onExpired = ::pausedTooLong,
    )
  private val gate = Object()

  @Volatile private var playing = true
  @Volatile private var active = false
  private var player: ListenPlayer? = null
  private var session: MediaSession? = null
  private var worker: Thread? = null
  private var artwork: ByteArray? = null
  private var title = ""
  private var artist = ""

  // Rejects with "not_foreground" or "session_failed". Foreground only.
  fun startSession(title: String, artist: String) {
    if (active) {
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
    playing = true
    active = true
    worker = Thread({ playbackLoop() }, "listen-playback").also { it.start() }
  }

  fun updateNowPlaying(title: String?, artist: String?) {
    if (!active) return
    // An absent field keeps its value.
    this.title = title ?: this.title
    this.artist = artist ?: this.artist
    player?.setNowPlaying(this.title, this.artist, artwork)
  }

  fun enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Boolean) {
    if (!active) return
    queue.enqueue(QueuedLine(id, text, locale, voiceId, rate), replaceQueued)
  }

  // Stops the current line, drops the queue, then emits remoteCommand { command: "jumpToLive" }.
  fun jumpToLive() {
    if (!active) return
    queue.jumpToLive()
  }

  fun pause() {
    if (!active) return
    setPlaying(false)
  }

  fun resume() {
    if (!active) return
    setPlaying(true)
  }

  fun endSession() {
    if (!active) return
    teardown()
  }

  // Outside a session: renders the line and plays it on the current route.
  fun previewVoice(voiceId: String, locale: String, text: String) {
    if (active) return
    val line = QueuedLine("preview", text, locale, voiceId, 1.0)
    Thread {
        playOne(line, previewControl)
        sink.close()
      }
      .also { it.name = "listen-preview" }
      .start()
  }

  fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = sink.setPlaysOn(choice)

  private val previewControl =
    object : StreamControl {
      override fun awaitResumed(): Boolean = true

      override fun isCancelled(): Boolean = false
    }

  private fun setPlaying(value: Boolean) {
    synchronized(gate) {
      playing = value
      gate.notifyAll()
    }
    player?.setPlaying(value)
    if (value) pauseTimer.stop() else pauseTimer.start()
  }

  // A tap on the lock screen or notification: do it, then tell JS.
  private fun onRemotePlayWhenReady(value: Boolean) {
    setPlaying(value)
    emit("remoteCommand", mapOf("command" to if (value) "play" else "pause"))
  }

  private fun pausedTooLong() {
    if (!active) return
    teardown()
    emit("sessionEnded", mapOf("reason" to "pausedTooLong"))
  }

  private fun teardown() {
    active = false
    pauseTimer.stop()
    queue.close()
    synchronized(gate) { gate.notifyAll() }
    stopCurrent()
    releaseSession()
  }

  private fun releaseSession() {
    ListenSessionHolder.session = null
    session?.release()
    player?.release()
    session = null
    player = null
    contextProvider()?.let { it.stopService(Intent(it, ListenService::class.java)) }
  }

  private fun stopCurrent() {
    sink.flush()
    if (renderer.isInitialized()) renderer.value.stop()
  }

  private fun emitOnMain(event: String, payload: Map<String, Any?>) {
    if (Looper.myLooper() == Looper.getMainLooper()) emit(event, payload) else main.post { emit(event, payload) }
  }

  private fun playbackLoop() {
    while (true) {
      val line = queue.take() ?: break
      val control =
        object : StreamControl {
          override fun awaitResumed(): Boolean {
            synchronized(gate) {
              while (!playing && active && !queue.isCancelled(line)) gate.wait(PAUSE_POLL_MS)
            }
            return active && !queue.isCancelled(line)
          }

          override fun isCancelled(): Boolean = !active || queue.isCancelled(line)
        }
      playOne(line, control)
      queue.finish(line)
    }
    sink.close()
  }

  // Renders, streams and drains one line, and reports it. Playback thread.
  private fun playOne(line: QueuedLine, control: StreamControl) {
    val rendered =
      try {
        renderer.value.render(line)
      } catch (e: IllegalStateException) {
        RenderResult.Failed("voice_unavailable")
      }
    when (rendered) {
      is RenderResult.Failed -> if (!control.isCancelled()) reportError(line, rendered.code)
      is RenderResult.Rendered -> {
        try {
          FileInputStream(rendered.file).use { input ->
            val result =
              try {
                PcmStreamer(sink).stream(WavReader(input), control) { emitOnMain("utteranceStart", mapOf("id" to line.id)) }
              } catch (e: IllegalArgumentException) {
                StreamResult.Failed("synthesis_failed")
              }
            when (result) {
              is StreamResult.Failed -> {
                sink.flush()
                reportError(line, result.code)
              }
              StreamResult.Cancelled -> Unit
              StreamResult.Finished -> if (drain(control)) emitOnMain("utteranceDone", mapOf("id" to line.id))
            }
          }
        } finally {
          rendered.file.delete()
        }
      }
    }
  }

  // True when everything written has played; false when the line was cancelled first.
  private fun drain(control: StreamControl): Boolean {
    val drained = CountDownLatch(1)
    sink.drain { drained.countDown() }
    while (!drained.await(PAUSE_POLL_MS, TimeUnit.MILLISECONDS)) {
      if (control.isCancelled()) return false
    }
    return !control.isCancelled()
  }

  private fun reportError(line: QueuedLine, code: String) {
    emitOnMain("utteranceError", mapOf("id" to line.id, "code" to code))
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

  companion object {
    private const val PAUSE_POLL_MS = 100L
  }
}
