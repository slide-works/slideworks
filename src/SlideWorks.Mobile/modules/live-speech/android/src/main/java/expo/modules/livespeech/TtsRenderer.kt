package expo.modules.livespeech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

// Renders one line to a WAV file with the shared engine (synthesizeToFile, never speak(), so the audio goes through the
// PcmSink and its route). Blocking: call on the playback thread. The engine comes from the VoiceCatalog on every call,
// so an engine that died and was re-created is picked up on the next line.
class TtsRenderer(private val catalog: VoiceCatalog, private val cacheDir: File) : LineRenderer {
  @Volatile private var active: TextToSpeech? = null
  @Volatile private var waiting: SynthesisWait? = null
  private val cancels = AtomicLong(0)
  private val tokens = AtomicLong(0)

  override fun render(line: QueuedLine): RenderResult {
    val engine = catalog.engine() ?: return RenderResult.Failed("voice_unavailable")
    if (!choose(engine, line)) return RenderResult.Failed("voice_unavailable")
    val file = File(cacheDir, "listen-${line.id.hashCode()}-${System.nanoTime()}.wav")
    // A unique utteranceId per synthesis: callbacks for any other id are ignored by the wait.
    val token = "${line.id}#${tokens.incrementAndGet()}"
    val wait = SynthesisWait(token, cancels)
    engine.setOnUtteranceProgressListener(
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = Unit

        override fun onDone(utteranceId: String?) = wait.onDone(utteranceId)

        // stop() on the engine ends the utterance with onStop, not onError: count down here or the wait runs to its
        // timeout (AND-P2: the newest line must start within 0.5 s of Jump to live).
        override fun onStop(utteranceId: String?, interrupted: Boolean) = wait.onEnded(utteranceId)

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) = wait.onEnded(utteranceId)

        override fun onError(utteranceId: String?, errorCode: Int) = wait.onEnded(utteranceId)
      }
    )
    active = engine
    waiting = wait
    try {
      if (wait.isCancelled()) return RenderResult.Failed("cancelled")
      if (engine.synthesizeToFile(line.text, Bundle(), file, token) != TextToSpeech.SUCCESS) {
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

  // Stops a line being synthesized now (jump to live, end of session). Any thread. Bumps the cancel generation first, so a
  // render that has not registered yet still cancels and a registered one comes back whatever the engine does.
  override fun stop() {
    cancels.incrementAndGet()
    waiting?.wake()
    active?.stop()
  }

  private fun choose(engine: TextToSpeech, line: QueuedLine): Boolean {
    val locale = Locale.forLanguageTag(line.locale)
    val ok =
      VoiceSelection.select(
        line.voiceId,
        selectVoice = { id ->
          val voice = engine.voices?.firstOrNull { it.name == id }
          voice != null && engine.setVoice(voice) != TextToSpeech.ERROR
        },
        selectLocale = {
          val result = engine.setLanguage(locale)
          result != TextToSpeech.LANG_MISSING_DATA && result != TextToSpeech.LANG_NOT_SUPPORTED
        },
      )
    if (!ok) return false
    engine.setSpeechRate(line.rate.toFloat())
    return true
  }

  companion object {
    private const val SYNTH_TIMEOUT_SECONDS = 20L
  }
}
