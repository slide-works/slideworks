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
