package expo.modules.livespeech

// Schedules a task; the returned function cancels it.
fun interface Scheduler {
  fun schedule(delayMs: Long, task: () -> Unit): () -> Unit
}

// Ends the session when playback stays paused for `limitMs` (10 minutes), so a forgotten pause doesn't hold the
// foreground service.
class PauseTimer(
  private val scheduler: Scheduler,
  private val onExpired: () -> Unit,
  private val limitMs: Long = TEN_MINUTES_MS,
) {
  private var cancel: (() -> Unit)? = null

  fun start() {
    cancel?.invoke()
    cancel = scheduler.schedule(limitMs) {
      cancel = null
      onExpired()
    }
  }

  fun stop() {
    cancel?.invoke()
    cancel = null
  }

  companion object {
    const val TEN_MINUTES_MS = 10L * 60 * 1000
  }
}
