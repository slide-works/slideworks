package expo.modules.livespeech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale

class TextToSpeechEngine(private val engine: TextToSpeech) : SynthesisEngine {
  override fun choose(line: QueuedLine): Boolean {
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

  override fun listen(onDone: (String?) -> Unit, onEnded: (String?) -> Unit) {
    engine.setOnUtteranceProgressListener(
      object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) = Unit

        override fun onDone(utteranceId: String?) = onDone(utteranceId)

        // stop() on the engine ends the utterance with onStop, not onError.
        override fun onStop(utteranceId: String?, interrupted: Boolean) = onEnded(utteranceId)

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) = onEnded(utteranceId)

        override fun onError(utteranceId: String?, errorCode: Int) = onEnded(utteranceId)
      }
    )
  }

  override fun synthesize(text: String, file: File, utteranceId: String): Boolean =
    engine.synthesizeToFile(text, Bundle(), file, utteranceId) == TextToSpeech.SUCCESS

  override fun stop() {
    engine.stop()
  }
}
