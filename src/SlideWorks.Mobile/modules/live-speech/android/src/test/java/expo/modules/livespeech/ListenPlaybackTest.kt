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
  override fun render(line: QueuedLine): RenderResult {
    if (line.voiceId == "missing") return RenderResult.Failed("voice_unavailable")
    val file = java.io.File.createTempFile("listen-test", ".wav")
    file.writeBytes(wav(ShortArray(3) { (line.text.length + it).toShort() }))
    return RenderResult.Rendered(file)
  }

  override fun stop() = Unit
}

private class ManualScheduler : Scheduler {
  var task: (() -> Unit)? = null

  override fun schedule(delayMs: Long, task: () -> Unit): () -> Unit {
    this.task = task
    return { this.task = null }
  }
}

private class Harness(sink: PcmSink = FakePcmSink()) {
  val events = java.util.concurrent.LinkedBlockingQueue<Pair<String, Map<String, Any?>>>()
  val scheduler = ManualScheduler()
  val playing = mutableListOf<Boolean>()
  var torndown = 0
  val core =
    PlaybackCore(
      sink,
      FakeRenderer(),
      { event, payload -> events.add(event to payload) },
      { it() },
      scheduler,
      onPlayingChanged = { playing.add(it) },
      onTeardown = { torndown++ },
    )

  // Waits (bounded) for an event; fails the test if it never comes.
  fun await(event: String): Map<String, Any?> {
    while (true) {
      val next = events.poll(5, java.util.concurrent.TimeUnit.SECONDS) ?: throw AssertionError("no $event event")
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
