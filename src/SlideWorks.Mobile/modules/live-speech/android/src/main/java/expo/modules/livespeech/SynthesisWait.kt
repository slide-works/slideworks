package expo.modules.livespeech

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

// What the render thread waits on for one synthesis. No Android types, so JVM tests cover it.
//
// - `token` is the utteranceId given to synthesizeToFile; callbacks for any other token (a late onStop of an earlier
//   line) are ignored.
// - Cancellation is a generation: `cancels` is bumped by stop(), and this wait is cancelled once the value it captured
//   by the caller (when the worker took the line, before any voice was chosen) has moved. A cancel that lands before the render registers still cancels it, and await() notices it
//   by polling even if nobody calls wake().
class SynthesisWait(private val token: String, private val cancels: AtomicLong, private val captured: Long) {
  enum class Outcome { Done, Failed, Cancelled, TimedOut }

  private val latch = CountDownLatch(1)
  @Volatile private var done = false

  fun isCancelled(): Boolean = cancels.get() != captured

  fun onDone(utteranceId: String?) {
    if (utteranceId != token) return
    if (!isCancelled()) done = true
    latch.countDown()
  }

  // onError and onStop: the engine gave up or was stopped; nothing was finished.
  fun onEnded(utteranceId: String?) {
    if (utteranceId == token) latch.countDown()
  }

  // After the generation was bumped: wakes the waiting thread now instead of at its next poll.
  fun wake() = latch.countDown()

  fun await(timeoutSeconds: Long): Outcome {
    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds)
    while (true) {
      if (isCancelled()) return Outcome.Cancelled
      if (latch.count == 0L) return if (done) Outcome.Done else Outcome.Failed
      val left = deadline - System.nanoTime()
      if (left <= 0) return Outcome.TimedOut
      latch.await(minOf(left, TimeUnit.MILLISECONDS.toNanos(POLL_MS)), TimeUnit.NANOSECONDS)
    }
  }

  companion object {
    private const val POLL_MS = 50L
  }
}
