package expo.modules.livespeech

import java.io.File
import java.util.concurrent.atomic.AtomicLong

// Renders one line to a WAV file. Blocking: call on the playback thread. No Android types, so JVM tests cover it.
//
// Cancellation: stop() bumps a generation. The caller captured the generation (token()) when it took the line, so a stop
// that lands anywhere after that (while a voice is being chosen, before the wait is registered, during synthesis)
// makes this render return "cancelled". Render checks the token before choosing, before synthesis and while waiting.
class SynthesisRenderer(private val engineProvider: () -> SynthesisEngine?, private val cacheDir: File) : LineRenderer {
  @Volatile private var active: SynthesisEngine? = null
  @Volatile private var waiting: SynthesisWait? = null
  private val cancels = AtomicLong(0)
  private val ids = AtomicLong(0)

  override fun token(): Long = cancels.get()

  override fun render(line: QueuedLine, token: Long): RenderResult {
    if (cancels.get() != token) return RenderResult.Failed("cancelled")
    val engine = engineProvider() ?: return RenderResult.Failed("voice_unavailable")
    if (!engine.choose(line)) return RenderResult.Failed("voice_unavailable")
    if (cancels.get() != token) return RenderResult.Failed("cancelled")
    val file = File(cacheDir, "listen-${line.id.hashCode()}-${System.nanoTime()}.wav")
    // A unique utteranceId per synthesis: callbacks for any other id are ignored by the wait.
    val utteranceId = "${line.id}#${ids.incrementAndGet()}"
    val wait = SynthesisWait(utteranceId, cancels, token)
    engine.listen(onDone = wait::onDone, onEnded = wait::onEnded)
    active = engine
    waiting = wait
    try {
      if (wait.isCancelled()) return RenderResult.Failed("cancelled")
      if (!engine.synthesize(line.text, file, utteranceId)) {
        file.delete()
        return RenderResult.Failed("synthesis_failed")
      }
      val outcome = wait.await(SYNTH_TIMEOUT_SECONDS)
      if (outcome != SynthesisWait.Outcome.Done) engine.stop()
      if (outcome == SynthesisWait.Outcome.Done && file.exists()) return RenderResult.Rendered(file)
      file.delete()
      return RenderResult.Failed(if (outcome == SynthesisWait.Outcome.Cancelled) "cancelled" else "synthesis_failed")
    } finally {
      waiting = null
      active = null
    }
  }

  // Any thread. Bumps the generation first, then wakes a registered wait and stops the engine.
  override fun stop() {
    cancels.incrementAndGet()
    waiting?.wake()
    active?.stop()
  }

  companion object {
    private const val SYNTH_TIMEOUT_SECONDS = 20L
  }
}
