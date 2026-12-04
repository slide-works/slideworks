package expo.modules.livespeech

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FakePcmSinkTest {
  private val format = PcmFormat(sampleRateHz = 22050)

  @Test
  fun FakePcmSink_WhenFlushed_ShouldReturnMinusOneFromWrite() {
    val sink = FakePcmSink()
    sink.open(format)
    assertEquals(2, sink.write(shortArrayOf(1, 2), 2))

    sink.flush()

    assertEquals(-1, sink.write(shortArrayOf(3), 1))
    assertEquals(listOf<Short>(1, 2), sink.frames)
  }

  @Test
  fun FakePcmSink_WhenDrained_ShouldCallOnDoneOnce() {
    val sink = FakePcmSink()
    sink.open(format)
    var done = 0

    sink.drain { done++ }

    assertEquals(1, done)
  }

  @Test
  fun FakePcmSink_WhenOpenedAfterFlush_ShouldAcceptWritesAgain() {
    val sink = FakePcmSink()
    sink.open(format)
    sink.flush()

    sink.open(format)

    assertEquals(1, sink.write(shortArrayOf(9), 1))
  }

  @Test
  fun FakePcmSink_WhenOpenFails_ShouldReturnFalseAndRecordNothing() {
    val sink = FakePcmSink(canOpen = false)

    assertFalse(sink.open(format))
    assertTrue(sink.opened.isEmpty())
  }

  @Test
  fun FakePcmSink_WhenWriteCountIsShorterThanTheArray_ShouldRecordOnlyCount() {
    val sink = FakePcmSink()
    sink.open(format)

    assertEquals(1, sink.write(shortArrayOf(5, 6, 7), 1))
    assertEquals(listOf<Short>(5), sink.frames)
  }
}
