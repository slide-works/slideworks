package expo.modules.livespeech

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// What the render thread waits on for one synthesis. The engine's progress callbacks and stop() all count the latch
// down: onDone, onError and onStop, plus cancel() from jump to live. No Android types, so JVM tests cover it.
class SynthesisWait {
  enum class Outcome { Done, Failed, Cancelled, TimedOut }

  private val latch = CountDownLatch(1)
  @Volatile private var done = false
  @Volatile private var cancelled = false

  fun onDone() {
    if (!cancelled) done = true
    latch.countDown()
  }

  // onError and onStop: the engine gave up or was stopped; nothing was finished.
  fun onEnded() = latch.countDown()

  fun cancel() {
    cancelled = true
    latch.countDown()
  }

  fun await(timeoutSeconds: Long): Outcome {
    val released = latch.await(timeoutSeconds, TimeUnit.SECONDS)
    return when {
      cancelled -> Outcome.Cancelled
      !released -> Outcome.TimedOut
      done -> Outcome.Done
      else -> Outcome.Failed
    }
  }
}
