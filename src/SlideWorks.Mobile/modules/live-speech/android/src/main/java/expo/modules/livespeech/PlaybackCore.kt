package expo.modules.livespeech

import java.io.FileInputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// The session's queue, worker and rules, with no Android types so JVM tests cover it. ListenPlayback adds the media
// session and the service around it.
//
// Threads: public calls are on the main thread. Each session has its own LineQueue and worker thread; previews run on
// one preview thread at a time. The worker or preview thread alone touches PcmSink.open/write/drain, and a session and
// a preview never run together: starting one stops and joins the other first. Events from those threads go out through
// `post` (to the main thread); events from main-thread calls go straight to `emit`.
class PlaybackCore(
  private val sink: PcmSink,
  private val renderer: LineRenderer,
  private val emit: (event: String, payload: Map<String, Any?>) -> Unit,
  private val post: (() -> Unit) -> Unit,
  scheduler: Scheduler,
  pauseLimitMs: Long = PauseTimer.TEN_MINUTES_MS,
  private val onPlayingChanged: (Boolean) -> Unit = {},
  private val onTeardown: () -> Unit = {},
) {
  private val gate = Object()
  private val pauseTimer = PauseTimer(scheduler, ::pausedTooLong, pauseLimitMs)

  @Volatile private var playing = true
  @Volatile var active = false
    private set

  private var queue: LineQueue? = null
  private var worker: Thread? = null
  private var preview: Preview? = null
  private var playsOn: PlaysOnChoice = PlaysOnChoice.Automatic

  private class Preview(val thread: Thread, val cancelled: AtomicBoolean)

  fun begin() {
    cancelPreview()
    val fresh = LineQueue(emit = emit, stopCurrent = ::stopCurrent)
    queue = fresh
    synchronized(gate) { playing = true }
    active = true
    worker = Thread({ playbackLoop(fresh) }, "listen-playback").also { it.start() }
  }

  fun enqueue(line: QueuedLine, replaceQueued: Boolean) {
    if (active) queue?.enqueue(line, replaceQueued)
  }

  fun jumpToLive() {
    if (active) queue?.jumpToLive()
  }

  fun setPlaying(value: Boolean) {
    if (!active) return
    synchronized(gate) {
      playing = value
      gate.notifyAll()
    }
    if (value) pauseTimer.stop() else pauseTimer.start()
    onPlayingChanged(value)
  }

  // endSession: tear down, then tell JS once.
  fun end() {
    if (!active) return
    teardown()
    emit("sessionEnded", mapOf("reason" to "ended"))
  }

  // Before a session there is nothing to route: answer unavailable and leave the sink alone (D48).
  fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult {
    if (!active) return PlaysOnResult.Unavailable
    val result = sink.setPlaysOn(choice)
    if (result == PlaysOnResult.Ok) playsOn = choice
    return result
  }

  // D46: headphones came out. Pause at once unless the speaker chose Loudspeaker or Earpiece, then tell JS. The routing
  // task calls this from its route-change callback.
  fun headphonesOut(output: String, outputsLeft: List<AudioOutputDto>) {
    if (!active) return
    val stays = playsOn is PlaysOnChoice.Loudspeaker || playsOn is PlaysOnChoice.Earpiece
    if (!stays) setPlaying(false)
    emit("headphonesOut", mapOf("output" to output, "outputsLeft" to outputsLeft.map { it.toMap() }))
  }

  // Outside a session: renders the line and plays it on the current route. A new preview stops the running one.
  fun preview(line: QueuedLine) {
    if (active) return
    cancelPreview()
    val cancelled = AtomicBoolean(false)
    val control =
      object : StreamControl {
        override fun awaitResumed() = !cancelled.get()

        override fun isCancelled() = cancelled.get()
      }
    val thread =
      Thread(
        {
          playOne(line, control)
          sink.close()
        },
        "listen-preview",
      )
    preview = Preview(thread, cancelled)
    thread.start()
  }

  private fun cancelPreview() {
    val running = preview ?: return
    preview = null
    running.cancelled.set(true)
    stopCurrent()
    running.thread.join(JOIN_MS)
  }

  private fun pausedTooLong() {
    if (!active) return
    teardown()
    emit("sessionEnded", mapOf("reason" to "pausedTooLong"))
  }

  private fun teardown() {
    active = false
    pauseTimer.stop()
    queue?.close()
    synchronized(gate) { gate.notifyAll() }
    stopCurrent()
    worker?.join(JOIN_MS)
    worker = null
    queue = null
    onTeardown()
  }

  private fun stopCurrent() {
    sink.flush()
    renderer.stop()
  }

  private fun playbackLoop(mine: LineQueue) {
    while (true) {
      val line = mine.take() ?: break
      val control =
        object : StreamControl {
          override fun awaitResumed(): Boolean {
            synchronized(gate) {
              while (!playing && active && !mine.isCancelled(line)) gate.wait(POLL_MS)
            }
            return active && !mine.isCancelled(line)
          }

          override fun isCancelled(): Boolean = !active || mine.isCancelled(line)
        }
      playOne(line, control)
      mine.finish(line)
    }
    sink.close()
  }

  // Renders, streams and drains one line, and reports it. Worker or preview thread.
  private fun playOne(line: QueuedLine, control: StreamControl) {
    val rendered = renderer.render(line)
    when (rendered) {
      is RenderResult.Failed -> if (!control.isCancelled()) reportError(line, rendered.code)
      is RenderResult.Rendered -> {
        try {
          FileInputStream(rendered.file).use { input ->
            val result =
              try {
                PcmStreamer(sink).stream(WavReader(input), control) {
                  post { emit("utteranceStart", mapOf("id" to line.id)) }
                }
              } catch (e: IllegalArgumentException) {
                StreamResult.Failed("synthesis_failed")
              }
            when (result) {
              is StreamResult.Failed -> {
                sink.flush()
                reportError(line, result.code)
              }
              StreamResult.Cancelled -> Unit
              StreamResult.Finished -> if (drain(control)) post { emit("utteranceDone", mapOf("id" to line.id)) }
            }
          }
        } finally {
          rendered.file.delete()
        }
      }
    }
  }

  private fun drain(control: StreamControl): Boolean {
    val drained = CountDownLatch(1)
    sink.drain { drained.countDown() }
    while (!drained.await(POLL_MS, TimeUnit.MILLISECONDS)) {
      if (control.isCancelled()) return false
    }
    return !control.isCancelled()
  }

  private fun reportError(line: QueuedLine, code: String) {
    post { emit("utteranceError", mapOf("id" to line.id, "code" to code)) }
  }

  companion object {
    private const val POLL_MS = 100L
    private const val JOIN_MS = 2000L
  }
}
