package expo.modules.livespeech

import java.io.FileInputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

// The session's queue, worker and rules, with no Android types so JVM tests cover it. ListenPlayback adds the media
// session and the service around it.
//
// Generations: `session` moves on begin and teardown, `lineEpoch` on Jump to live. Each worker's sink is gated by its
// session, and every event posted to the main thread carries both and is dropped on delivery if either moved on, so
// nothing stale reaches JS or the next session's track. A new sink thread first joins the one before it.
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
  private val joinMs: Long = JOIN_MS,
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
  private var lastSinkThread: Thread? = null
  private val session = AtomicInteger(0)
  private val lineEpoch = AtomicInteger(0)
  private var preview: Preview? = null
  private var playsOn: PlaysOnChoice = PlaysOnChoice.Automatic

  private class Preview(val thread: Thread, val cancelled: AtomicBoolean)

  // What a line reports as it plays. A preview reports nothing (C8).
  private class Lifecycle(val started: () -> Unit, val done: () -> Unit, val failed: (String) -> Unit) {
    companion object {
      val SILENT = Lifecycle({}, {}, {})
    }
  }

  fun begin() {
    cancelPreview()
    queue?.close()
    val mine = session.incrementAndGet()
    val fresh = LineQueue(emit = emit, stopCurrent = ::stopCurrent)
    queue = fresh
    synchronized(gate) { playing = true }
    active = true
    val before = lastSinkThread
    val thread =
      Thread(
        {
          before?.join()
          playbackLoop(fresh, mine)
        },
        "listen-playback",
      )
    worker = thread
    lastSinkThread = thread
    thread.start()
  }

  fun enqueue(line: QueuedLine, replaceQueued: Boolean) {
    if (active) queue?.enqueue(line, replaceQueued)
  }

  fun jumpToLive() {
    if (!active) return
    lineEpoch.incrementAndGet()
    queue?.jumpToLive()
  }

  fun setPlaying(value: Boolean) {
    if (!active) return
    val wasPlaying: Boolean
    synchronized(gate) {
      wasPlaying = playing
      playing = value
      gate.notifyAll()
    }
    // D47: the 10 minutes run from the playing -> paused transition; a repeated pause doesn't restart them.
    if (value) pauseTimer.stop() else if (wasPlaying) pauseTimer.start()
    onPlayingChanged(value)
  }

  // endSession: tear down, then tell JS once.
  fun end() {
    if (!active) return
    teardown()
    emit("sessionEnded", mapOf("reason" to "ended"))
  }

  fun destroy() {
    if (active) teardown()
    cancelPreview()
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
    val before = lastSinkThread
    val token = renderer.token()
    val thread =
      Thread(
        {
          before?.join()
          val gated = GatedSink(sink) { !cancelled.get() }
          if (!cancelled.get()) playOne(line, token, control, gated, Lifecycle.SILENT)
          gated.close()
        },
        "listen-preview",
      )
    preview = Preview(thread, cancelled)
    lastSinkThread = thread
    thread.start()
  }

  private fun cancelPreview() {
    val running = preview ?: return
    preview = null
    running.cancelled.set(true)
    stopCurrent()
    running.thread.join(joinMs)
  }

  private fun pausedTooLong() {
    if (!active) return
    teardown()
    emit("sessionEnded", mapOf("reason" to "pausedTooLong"))
  }

  private fun teardown() {
    active = false
    session.incrementAndGet()
    pauseTimer.stop()
    queue?.close()
    synchronized(gate) { gate.notifyAll() }
    stopCurrent()
    worker?.join(joinMs)
    worker = null
    queue = null
    onTeardown()
  }

  private fun stopCurrent() {
    sink.flush()
    renderer.stop()
  }

  private fun playbackLoop(mine: LineQueue, mySession: Int) {
    val gated = GatedSink(sink) { session.get() == mySession }
    while (true) {
      val line = mine.take() ?: break
      // The cancellation token is taken before anything else, so a Jump to live after this point cancels the render.
      val renderToken = renderer.token()
      val epoch = lineEpoch.get()
      if (mine.isCancelled(line) || session.get() != mySession) {
        mine.finish(line)
        continue
      }
      val control =
        object : StreamControl {
          override fun awaitResumed(): Boolean {
            synchronized(gate) {
              while (!playing && !isCancelled()) gate.wait(POLL_MS)
            }
            return !isCancelled()
          }

          override fun isCancelled(): Boolean = session.get() != mySession || mine.isCancelled(line)
        }
      // Posted events are checked on delivery: dropped once the session or the line epoch moved on.
      fun deliver(event: String, payload: Map<String, Any?>) =
        post { if (session.get() == mySession && lineEpoch.get() == epoch) emit(event, payload) }
      val lifecycle =
        Lifecycle(
          started = { deliver("utteranceStart", mapOf("id" to line.id)) },
          done = { deliver("utteranceDone", mapOf("id" to line.id)) },
          failed = { code -> deliver("utteranceError", mapOf("id" to line.id, "code" to code)) },
        )
      playOne(line, renderToken, control, gated, lifecycle)
      mine.finish(line)
    }
    gated.close()
  }

  // Renders, streams and drains one line, and reports it through `lifecycle`. Worker or preview thread.
  private fun playOne(line: QueuedLine, renderToken: Long, control: StreamControl, out: PcmSink, lifecycle: Lifecycle) {
    if (control.isCancelled()) return
    val rendered = renderer.render(line, renderToken)
    when (rendered) {
      is RenderResult.Failed -> if (!control.isCancelled()) lifecycle.failed(rendered.code)
      is RenderResult.Rendered -> {
        try {
          FileInputStream(rendered.file).use { input ->
            val result =
              try {
                PcmStreamer(out).stream(WavReader(input), control) { lifecycle.started() }
              } catch (e: IllegalArgumentException) {
                StreamResult.Failed("synthesis_failed")
              }
            when (result) {
              is StreamResult.Failed -> {
                out.flush()
                if (!control.isCancelled()) lifecycle.failed(result.code)
              }
              StreamResult.Cancelled -> Unit
              StreamResult.Finished -> if (drain(out, control)) lifecycle.done()
            }
          }
        } finally {
          rendered.file.delete()
        }
      }
    }
  }

  private fun drain(out: PcmSink, control: StreamControl): Boolean {
    val drained = CountDownLatch(1)
    out.drain { drained.countDown() }
    while (!drained.await(POLL_MS, TimeUnit.MILLISECONDS)) {
      if (control.isCancelled()) return false
    }
    return !control.isCancelled()
  }


  companion object {
    private const val POLL_MS = 100L
    private const val JOIN_MS = 2000L
  }
}
