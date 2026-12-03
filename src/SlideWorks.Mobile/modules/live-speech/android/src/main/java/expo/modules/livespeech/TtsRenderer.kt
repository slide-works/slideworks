package expo.modules.livespeech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// Renders a line to a WAV file. TtsRenderer is the engine-backed one; tests give a fake.
interface LineRenderer {
  fun render(line: QueuedLine): RenderResult

  fun stop()
}

// A voice the line names must be found and selected; only a line with no voice uses the locale (C8: never fall back).
object VoiceSelection {
  fun select(voiceId: String?, selectVoice: (String) -> Boolean, selectLocale: () -> Boolean): Boolean =
    if (voiceId != null) selectVoice(voiceId) else selectLocale()
}

sealed class RenderResult {
  data class Rendered(val file: File) : RenderResult()

  data class Failed(val code: String) : RenderResult()
}

// Renders one line to a WAV file with the shared engine (synthesizeToFile, never speak(), so the audio goes through the
// PcmSink and its route). Blocking: call on the playback thread. The engine comes from the VoiceCatalog on every call,
// so an engine that died and was re-created is picked up on the next line.
class TtsRenderer(private val catalog: VoiceCatalog, private val cacheDir: File) : LineRenderer {
  @Volatile private var active: TextToSpeech? = null

  override fun render(line: QueuedLine): RenderResult {
    val engine = catalog.engine() ?: return RenderResult.Failed("voice_unavailable")
    if (!choose(engine, line)) return RenderResult.Failed("voice_unavailable")
    val file = File(cacheDir, "listen-${line.id.hashCode()}-${System.nanoTime()}.wav")
    val done = CountDownLatch(1)
    val ok = AtomicBoolean(false)
    engine.setOnUtteranceProgressListener(
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = Unit

        override fun onDone(utteranceId: String?) {
          ok.set(true)
          done.countDown()
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) = done.countDown()

        override fun onError(utteranceId: String?, errorCode: Int) = done.countDown()
      }
    )
    active = engine
    try {
      if (engine.synthesizeToFile(line.text, Bundle(), file, line.id) != TextToSpeech.SUCCESS) {
        file.delete()
        return RenderResult.Failed("synthesis_failed")
      }
      if (!done.await(SYNTH_TIMEOUT_SECONDS, TimeUnit.SECONDS)) engine.stop()
    } finally {
      active = null
    }
    if (!ok.get() || !file.exists()) {
      file.delete()
      return RenderResult.Failed("synthesis_failed")
    }
    return RenderResult.Rendered(file)
  }

  // Stops a line being synthesized now (jump to live, end of session). Any thread.
  override fun stop() {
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
