package expo.modules.livespeech

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private fun line(id: String) = QueuedLine(id, "text $id", "en-US", null, 1.0)

class LineQueueTest {
  private val events = mutableListOf<Pair<String, Map<String, Any?>>>()
  private var stopped = 0
  private val queue = LineQueue({ event, payload -> events.add(event to payload) }, { stopped++ })

  @Test
  fun LineQueue_WhenReplaceQueued_ShouldDropWaitingLines() {
    queue.enqueue(line("a"), false)
    queue.enqueue(line("b"), false)
    val playing = queue.take()
    queue.enqueue(line("c"), false)
    queue.enqueue(line("d"), true)

    assertEquals("a", playing?.id)
    assertEquals(listOf("d"), queue.waitingIds())
    assertTrue(!queue.isCancelled(playing!!))
  }

  @Test
  fun LineQueue_WhenJumpToLive_ShouldDropCurrentAndQueuedThenEmitJumpToLive() {
    queue.enqueue(line("a"), false)
    queue.enqueue(line("b"), false)
    val playing = queue.take()!!
    queue.enqueue(line("c"), false)

    queue.jumpToLive()

    assertTrue(queue.isCancelled(playing))
    assertEquals(emptyList<String>(), queue.waitingIds())
    assertEquals(1, stopped)
    assertEquals(listOf("remoteCommand" to mapOf<String, Any?>("command" to "jumpToLive")), events)
  }
}

class PcmStreamerTest {
  private val control =
    object : StreamControl {
      override fun awaitResumed() = true

      override fun isCancelled() = false
    }

  @Test
  fun PcmStreamer_WhenSinkWriteFails_ShouldEndLineWithError() {
    val fake = FakePcmSink()
    val failing =
      object : PcmSink by fake {
        override fun write(frames: ShortArray, count: Int): Int = -1
      }
    val result = PcmStreamer(failing).stream(WavReader(ByteArrayInputStream(wav(shortArrayOf(1, 2, 3)))), control) {}

    assertEquals(StreamResult.Failed("synthesis_failed"), result)
    assertEquals(1, fake.opened.size)
  }

  @Test
  fun PcmStreamer_WhenSinkAccepts_ShouldWriteEveryFrameInOrder() {
    val sink = FakePcmSink()
    var started = 0
    val result =
      PcmStreamer(sink, bufferFrames = 2).stream(WavReader(ByteArrayInputStream(wav(shortArrayOf(1, 2, 3, 4, 5)))), control) {
        started++
      }

    assertEquals(StreamResult.Finished, result)
    assertEquals(listOf<Short>(1, 2, 3, 4, 5), sink.frames)
    assertEquals(1, started)
  }
}

class PauseTimerTest {
  private class FakeScheduler : Scheduler {
    var delay = -1L
    var task: (() -> Unit)? = null

    override fun schedule(delayMs: Long, task: () -> Unit): () -> Unit {
      delay = delayMs
      this.task = task
      return { this.task = null }
    }
  }

  @Test
  fun PauseTimer_WhenPausedTenMinutes_ShouldEndSession() {
    val scheduler = FakeScheduler()
    var ended = 0
    val timer = PauseTimer(scheduler, { ended++ })

    timer.start()
    assertEquals(600_000L, scheduler.delay)
    scheduler.task?.invoke()

    assertEquals(1, ended)
  }

  @Test
  fun PauseTimer_WhenResumedBeforeTenMinutes_ShouldNotEndSession() {
    val scheduler = FakeScheduler()
    var ended = 0
    val timer = PauseTimer(scheduler, { ended++ })

    timer.start()
    timer.stop()

    assertEquals(null, scheduler.task)
    assertEquals(0, ended)
  }
}

class WavReaderTest {
  @Test
  fun WavReader_WhenSynthFileRead_ShouldYieldPcmFrames() {
    val reader = WavReader(ByteArrayInputStream(wav(shortArrayOf(1, -2, 300, Short.MIN_VALUE), rate = 22050)))
    val buffer = ShortArray(10)

    assertEquals(PcmFormat(22050, 1), reader.format)
    assertEquals(4, reader.read(buffer))
    assertEquals(listOf<Short>(1, -2, 300, Short.MIN_VALUE), buffer.take(4))
    assertEquals(-1, reader.read(buffer))
  }
}

// A 16-bit mono WAV with an extra LIST chunk before the data, as engines sometimes write.
private fun wav(samples: ShortArray, rate: Int = 16000): ByteArray {
  val out = ByteArrayOutputStream()
  fun le32(v: Int) = repeat(4) { out.write((v shr (8 * it)) and 0xFF) }
  fun le16(v: Int) = repeat(2) { out.write((v shr (8 * it)) and 0xFF) }
  val data = samples.size * 2
  out.write("RIFF".toByteArray())
  le32(4 + 24 + 12 + 8 + data)
  out.write("WAVE".toByteArray())
  out.write("fmt ".toByteArray())
  le32(16)
  le16(1)
  le16(1)
  le32(rate)
  le32(rate * 2)
  le16(2)
  le16(16)
  out.write("LIST".toByteArray())
  le32(4)
  out.write("INFO".toByteArray())
  out.write("data".toByteArray())
  le32(data)
  samples.forEach { le16(it.toInt()) }
  return out.toByteArray()
}

// Renders every line to a small WAV of its text length; a voice named "missing" is refused, as the real renderer does.
private class FakeRenderer : LineRenderer {
  override fun token() = 0L

  override fun render(line: QueuedLine, token: Long): RenderResult {
    if (line.voiceId == "missing") return RenderResult.Failed("voice_unavailable")
    val file = java.io.File.createTempFile("listen-test", ".wav")
    file.writeBytes(wav(ShortArray(3) { (line.text.length + it).toShort() }))
    return RenderResult.Rendered(file)
  }

  override fun stop() = Unit
}

private class ManualScheduler : Scheduler {
  var task: (() -> Unit)? = null
  var scheduled = 0

  override fun schedule(delayMs: Long, task: () -> Unit): () -> Unit {
    scheduled++
    this.task = task
    return { this.task = null }
  }
}

private class Harness(
  sink: PcmSink = FakePcmSink(),
  renderer: LineRenderer = FakeRenderer(),
  post: (() -> Unit) -> Unit = { it() },
  joinMs: Long = 2000L,
) {
  val events = java.util.concurrent.LinkedBlockingQueue<Pair<String, Map<String, Any?>>>()
  val scheduler = ManualScheduler()
  val playing = mutableListOf<Boolean>()
  var torndown = 0
  val core =
    PlaybackCore(
      sink,
      renderer,
      { event, payload -> events.add(event to payload) },
      post,
      scheduler,
      joinMs = joinMs,
      onPlayingChanged = { playing.add(it) },
      onTeardown = { torndown++ },
    )

  val seen = mutableListOf<Pair<String, Map<String, Any?>>>()

  // Waits (bounded) for an event; fails the test if it never comes. Everything it passes over lands in `seen`.
  fun await(event: String): Map<String, Any?> {
    while (true) {
      val next = events.poll(5, java.util.concurrent.TimeUnit.SECONDS) ?: throw AssertionError("no $event event")
      seen.add(next)
      if (next.first == event) return next.second
    }
  }
}

class PlaybackCoreTest {
  @Test
  fun PlaybackCore_WhenSessionEndedByPauseTimerThenStartedAgain_ShouldPlayNewLines() {
    val sink = FakePcmSink()
    val h = Harness(sink)
    h.core.begin()
    h.core.setPlaying(false)
    h.scheduler.task!!.invoke()
    assertEquals("pausedTooLong", h.await("sessionEnded")["reason"])

    h.core.begin()
    h.core.enqueue(line("a"), false)

    assertEquals("a", h.await("utteranceDone")["id"])
    assertEquals(3, sink.frames.size)
    h.core.end()
  }

  @Test
  fun PlaybackCore_WhenEndSession_ShouldEmitEndedExactlyOnce() {
    val h = Harness()
    h.core.begin()
    h.core.end()
    h.core.end()

    assertEquals("ended", h.await("sessionEnded")["reason"])
    assertEquals(null, h.events.poll())
    assertEquals(1, h.torndown)
  }

  @Test
  fun PlaybackCore_WhenVoiceMissing_ShouldFailWithVoiceUnavailable() {
    val h = Harness()
    h.core.begin()
    h.core.enqueue(QueuedLine("v", "hi", "en-US", "missing", 1.0), false)

    assertEquals(mapOf<String, Any?>("id" to "v", "code" to "voice_unavailable"), h.await("utteranceError"))
    h.core.end()
  }

  @Test
  fun PlaybackCore_WhenSetPlaysOnBeforeSession_ShouldAnswerUnavailableAndLeaveSink() {
    val sink = FakePcmSink()
    val h = Harness(sink)

    assertEquals(PlaysOnResult.Unavailable, h.core.setPlaysOn(PlaysOnChoice.Loudspeaker))
    assertEquals(PlaysOnChoice.Automatic, sink.playsOn)
  }

  @Test
  fun PlaybackCore_WhenPreviewThenStart_ShouldNotInterleaveWrites() {
    val sink = FakePcmSink()
    val h = Harness(sink)
    h.core.preview(line("p"))
    h.core.begin()
    h.core.enqueue(QueuedLine("s", "session!", "en-US", null, 1.0), false)
    h.await("utteranceDone")
    h.core.end()

    // Whole lines in order: any preview frames come first, then the session line's 3 frames ("session!" is 8 long).
    val written = sink.frames.toList()
    assertEquals(listOf<Short>(8, 9, 10), written.takeLast(3))
    assertTrue(written.size == 3 || written.take(3) == listOf<Short>(1, 2, 3))
  }

  @Test
  fun PlaybackCore_WhenHeadphonesOut_ShouldPauseUnlessLoudspeakerOrEarpieceChosen() {
    val left = listOf(AudioOutputDto("speaker", "loudspeaker", "Speaker"))
    val automatic = Harness()
    automatic.core.begin()
    automatic.core.headphonesOut("Buds", left)
    assertEquals(listOf(false), automatic.playing)
    assertEquals("Buds", automatic.await("headphonesOut")["output"])
    automatic.core.end()

    val loud = Harness()
    loud.core.begin()
    loud.core.setPlaysOn(PlaysOnChoice.Loudspeaker)
    loud.core.headphonesOut("Buds", left)
    assertEquals(emptyList<Boolean>(), loud.playing)
    loud.await("headphonesOut")
    loud.core.end()
  }
}

// Blocks rendering of line "a" until released, as an engine in the middle of synthesis does.
private class BlockingRenderer : LineRenderer {
  val entered = java.util.concurrent.CountDownLatch(1)
  val release = java.util.concurrent.CountDownLatch(1)
  private val inner = FakeRenderer()

  override fun token() = 0L

  override fun render(line: QueuedLine, token: Long): RenderResult {
    if (line.id == "a") {
      entered.countDown()
      release.await(5, java.util.concurrent.TimeUnit.SECONDS)
    }
    return inner.render(line, token)
  }

  override fun stop() = Unit
}

class PlaybackCoreReviewTest {
  @Test
  fun PlaybackCore_WhenPreview_ShouldEmitNoLifecycleEvents() {
    val sink = FakePcmSink()
    val h = Harness(sink)
    h.core.preview(QueuedLine("preview", "hello", "en-US", null, 1.0))
    h.core.preview(QueuedLine("preview", "missing", "en-US", "missing", 1.0))
    h.core.begin()
    h.core.enqueue(line("s"), false)
    h.await("utteranceDone")
    h.core.end()

    assertTrue(h.seen.none { it.second["id"] == "preview" })
    assertTrue(h.events.none { it.second["id"] == "preview" })
  }

  @Test
  fun PlaybackCore_WhenPausedAgainOrHeadphonesOut_ShouldKeepTheFirstPauseTimer() {
    val h = Harness()
    h.core.begin()
    h.core.setPlaying(false)
    h.core.setPlaying(false)
    h.core.headphonesOut("Buds", emptyList())

    assertEquals(1, h.scheduler.scheduled)
    h.scheduler.task!!.invoke()
    assertEquals("pausedTooLong", h.await("sessionEnded")["reason"])
  }

  @Test
  fun PlaybackCore_WhenResumedThenPausedAgain_ShouldStartTimerAfresh() {
    val h = Harness()
    h.core.begin()
    h.core.setPlaying(false)
    h.core.setPlaying(true)
    assertEquals(null, h.scheduler.task)
    h.core.setPlaying(false)

    assertEquals(2, h.scheduler.scheduled)
    h.core.end()
    assertEquals(null, h.scheduler.task)
  }

  @Test
  fun PlaybackCore_WhenJumpToLiveWhileLineStarting_ShouldDropItsStaleEvents() {
    val posts = java.util.concurrent.LinkedBlockingQueue<() -> Unit>()
    val h = Harness(post = { posts.add(it) })
    h.core.begin()
    h.core.enqueue(line("a"), false)
    val first = posts.poll(5, java.util.concurrent.TimeUnit.SECONDS) ?: throw AssertionError("nothing posted")

    h.core.jumpToLive()
    first()
    while (true) (posts.poll(200, java.util.concurrent.TimeUnit.MILLISECONDS) ?: break)()
    h.core.end()

    assertTrue(h.events.none { it.first == "utteranceStart" || it.first == "utteranceDone" })
  }

  @Test
  fun PlaybackCore_WhenOldWorkerOutlivesJoin_ShouldNotWriteIntoNewSession() {
    val sink = FakePcmSink()
    val renderer = BlockingRenderer()
    val h = Harness(sink, renderer, joinMs = 50L)
    h.core.begin()
    h.core.enqueue(QueuedLine("a", "aa", "en-US", null, 1.0), false)
    assertTrue(renderer.entered.await(5, java.util.concurrent.TimeUnit.SECONDS))
    h.core.end()
    h.core.begin()
    h.core.enqueue(QueuedLine("b", "bbbbb", "en-US", null, 1.0), false)
    renderer.release.countDown()

    assertEquals("b", h.await("utteranceDone")["id"])
    h.core.end()
    assertEquals(listOf<Short>(5, 6, 7), sink.frames.toList())
  }
}

class SynthesisWaitTest {
  private val cancels = java.util.concurrent.atomic.AtomicLong(0)

  @Test(timeout = 5000)
  fun SynthesisWait_WhenEngineStopped_ShouldReleaseAtOnce() {
    val wait = SynthesisWait("t1", cancels, cancels.get())
    wait.onEnded("t1")
    assertEquals(SynthesisWait.Outcome.Failed, wait.await(20))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenCancelBumpedBeforeAwait_ShouldReturnCancelledWithoutWaiting() {
    val wait = SynthesisWait("t1", cancels, cancels.get())
    cancels.incrementAndGet()

    assertEquals(SynthesisWait.Outcome.Cancelled, wait.await(20))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenCancelledFromAnotherThread_ShouldReleaseWithoutTimeout() {
    val wait = SynthesisWait("t1", cancels, cancels.get())
    Thread {
        cancels.incrementAndGet()
        wait.wake()
      }
      .start()

    assertEquals(SynthesisWait.Outcome.Cancelled, wait.await(20))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenDoneAfterCancel_ShouldStayCancelled() {
    val wait = SynthesisWait("t1", cancels, cancels.get())
    cancels.incrementAndGet()
    wait.onDone("t1")
    assertEquals(SynthesisWait.Outcome.Cancelled, wait.await(1))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenDone_ShouldBeDone() {
    val wait = SynthesisWait("t1", cancels, cancels.get())
    wait.onDone("t1")
    assertEquals(SynthesisWait.Outcome.Done, wait.await(1))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenLateStopForOldToken_ShouldNotFailCurrentWait() {
    val wait = SynthesisWait("new", cancels, cancels.get())
    wait.onEnded("old")
    wait.onDone("old")
    wait.onDone("new")

    assertEquals(SynthesisWait.Outcome.Done, wait.await(1))
  }

  @Test(timeout = 5000)
  fun SynthesisWait_WhenOnlyOldTokenCalls_ShouldStillTimeOut() {
    val wait = SynthesisWait("new", cancels, cancels.get())
    wait.onEnded("old")

    assertEquals(SynthesisWait.Outcome.TimedOut, wait.await(0))
  }
}

class GatedSinkTest {
  @Test
  fun GatedSink_WhenNoLongerLive_ShouldRefuseOpenAndWrite() {
    val sink = FakePcmSink()
    var live = true
    val gated = GatedSink(sink) { live }
    assertTrue(gated.open(PcmFormat(16000)))
    assertEquals(2, gated.write(shortArrayOf(1, 2), 2))

    live = false

    assertTrue(!gated.open(PcmFormat(16000)))
    assertEquals(-1, gated.write(shortArrayOf(3), 1))
    gated.close()
    assertEquals(listOf<Short>(1, 2), sink.frames.toList())
    assertEquals(1, sink.closeCount)
  }
}

class PlaybackCoreCloseTest {
  @Test
  fun PlaybackCore_WhenSessionEndsAfterCompletedLine_ShouldCloseSinkOnce() {
    val sink = FakePcmSink()
    val h = Harness(sink)
    h.core.begin()
    h.core.enqueue(line("a"), false)
    h.await("utteranceDone")
    h.core.end()

    assertEquals(1, sink.closeCount)
  }

  @Test
  fun PlaybackCore_WhenSessionsRepeat_ShouldCloseSinkOncePerSession() {
    val sink = FakePcmSink()
    val h = Harness(sink)
    repeat(3) {
      h.core.begin()
      h.core.enqueue(line("a$it"), false)
      h.await("utteranceDone")
      h.core.end()
    }
    // The last worker closes as it exits; begin of the next session joins the one before it.
    h.core.begin()
    h.core.end()

    assertEquals(4, sink.closeCount)
  }
}

private class RecordingControls : ListenControls {
  val calls = mutableListOf<String>()

  override fun startSession(title: String, artist: String) {
    calls.add("startSession")
  }

  override fun updateNowPlaying(title: String?, artist: String?) {
    calls.add("updateNowPlaying")
  }

  override fun enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Boolean) {
    calls.add("enqueue")
  }

  override fun jumpToLive() {
    calls.add("jumpToLive")
  }

  override fun pause() {
    calls.add("pause")
  }

  override fun resume() {
    calls.add("resume")
  }

  override fun endSession() {
    calls.add("endSession")
  }

  override fun previewVoice(voiceId: String, locale: String, text: String) {
    calls.add("previewVoice")
  }

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult {
    calls.add("setPlaysOn")
    return PlaysOnResult.Unavailable
  }
}

class ListenEntryPointsTest {
  private val tasks = ArrayDeque<Runnable>()
  private val controls = RecordingControls()
  private val entry = ListenEntryPoints(controls) { tasks.addLast(it) }

  private fun runMain() {
    while (tasks.isNotEmpty()) tasks.removeFirst().run()
  }

  @Test
  fun ListenEntryPoints_WhenCalled_ShouldTouchControlsOnlyThroughTheMainExecutorInOrder() {
    entry.call({ startSession("t", "a") }) {}
    entry.fire { enqueue("a", "x", "en", null, 1.0, false) }
    entry.fire { jumpToLive() }
    entry.fire { pause() }
    entry.fire { resume() }
    entry.fire { updateNowPlaying("t", null) }
    entry.call({ previewVoice("v", "en", "hi") }) {}
    entry.call({ setPlaysOn(PlaysOnChoice.Loudspeaker) }) {}
    entry.call({ endSession() }) {}

    assertEquals(emptyList<String>(), controls.calls)
    runMain()
    assertEquals(
      listOf("startSession", "enqueue", "jumpToLive", "pause", "resume", "updateNowPlaying", "previewVoice", "setPlaysOn", "endSession"),
      controls.calls,
    )
  }

  @Test
  fun ListenEntryPoints_WhenCallReturns_ShouldDeliverResultOnlyAfterTheWork() {
    var answer: Result<PlaysOnResult>? = null
    entry.call({ setPlaysOn(PlaysOnChoice.Earpiece) }) { answer = it }

    assertEquals(null, answer)
    runMain()
    assertEquals(PlaysOnResult.Unavailable, answer?.getOrNull())
    assertEquals(listOf("setPlaysOn"), controls.calls)
  }

  @Test
  fun ListenEntryPoints_WhenCallThrows_ShouldDeliverTheFailure() {
    val failing =
      object : ListenControls by RecordingControls() {
        override fun startSession(title: String, artist: String) = throw ListenSessionException("not_foreground")
      }
    var answer: Result<Unit>? = null
    ListenEntryPoints(failing) { tasks.addLast(it) }.call({ startSession("t", "a") }) { answer = it }
    runMain()

    assertEquals("not_foreground", (answer?.exceptionOrNull() as ListenSessionException).code)
  }
}

private class FakeEngine(private val onChoose: () -> Boolean = { true }) : SynthesisEngine {
  var synthesized = 0
  var stopped = 0

  override fun choose(line: QueuedLine) = onChoose()

  override fun listen(onDone: (String?) -> Unit, onEnded: (String?) -> Unit) = Unit

  override fun synthesize(text: String, file: java.io.File, utteranceId: String): Boolean {
    synthesized++
    return true
  }

  override fun stop() {
    stopped++
  }
}

class SynthesisRendererTest {
  private val dir = java.nio.file.Files.createTempDirectory("synth").toFile()

  @Test(timeout = 10000)
  fun SynthesisRenderer_WhenStoppedWhileChoosingVoice_ShouldReturnCancelledWithoutSynthesizing() {
    val choosing = java.util.concurrent.CountDownLatch(1)
    val proceed = java.util.concurrent.CountDownLatch(1)
    val engine =
      FakeEngine {
        choosing.countDown()
        proceed.await()
        true
      }
    val renderer = SynthesisRenderer({ engine }, dir)
    val token = renderer.token()
    var result: RenderResult? = null
    val thread = Thread { result = renderer.render(line("a"), token) }
    thread.start()

    choosing.await()
    renderer.stop()
    proceed.countDown()
    thread.join()

    assertEquals(RenderResult.Failed("cancelled"), result)
    assertEquals(0, engine.synthesized)
  }

  @Test(timeout = 10000)
  fun SynthesisRenderer_WhenStoppedBeforeRender_ShouldReturnCancelledWithoutChoosing() {
    val engine = FakeEngine()
    val renderer = SynthesisRenderer({ engine }, dir)
    val token = renderer.token()
    renderer.stop()

    assertEquals(RenderResult.Failed("cancelled"), renderer.render(line("a"), token))
    assertEquals(0, engine.synthesized)
  }

  @Test(timeout = 10000)
  fun SynthesisRenderer_WhenTokenIsFresh_ShouldSynthesize() {
    val engine = FakeEngine()
    val renderer = SynthesisRenderer({ engine }, dir)
    renderer.stop()
    val token = renderer.token()
    val result = java.util.concurrent.atomic.AtomicReference<RenderResult>()
    val thread = Thread { result.set(renderer.render(line("a"), token)) }
    thread.start()
    // The engine never calls back, so the render waits; a stop releases it.
    while (engine.synthesized == 0) Thread.yield()
    renderer.stop()
    thread.join()

    assertEquals(RenderResult.Failed("cancelled"), result.get())
    assertEquals(1, engine.synthesized)
  }
}

class VoiceSelectionTest {
  @Test
  fun VoiceSelection_WhenNamedVoiceNotSelectable_ShouldFailWithoutUsingLocale() {
    var localeUsed = false
    val ok = VoiceSelection.select("gone", { false }, { localeUsed = true; true })

    assertTrue(!ok)
    assertTrue(!localeUsed)
  }

  @Test
  fun VoiceSelection_WhenNoVoiceNamed_ShouldUseLocale() {
    assertTrue(VoiceSelection.select(null, { false }, { true }))
  }
}
