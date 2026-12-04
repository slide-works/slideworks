package expo.modules.livespeech

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice

// Mirrors C8's NativeVoice. quality is "default", "enhanced" or "premium".
data class NativeVoiceDto(
  val id: String,
  val name: String,
  val locale: String,
  val quality: String,
  val needsDownload: Boolean,
  val requiresNetwork: Boolean,
) {
  fun toMap(): Map<String, Any> =
    mapOf(
      "id" to id,
      "name" to name,
      "locale" to locale,
      "quality" to quality,
      "needsDownload" to needsDownload,
      "requiresNetwork" to requiresNetwork,
    )
}

// Android internal seam (contract C8): the text-to-speech engine and its voices. One shared engine, owned here, so
// playback and routing use the same one.
interface VoiceCatalog {
  // onReady runs on the main thread, with an empty list when the engine isn't ready in 3 seconds.
  fun voices(onReady: (List<NativeVoiceDto>) -> Unit)

  // Starts the system voice-data installer. False when there is none.
  fun installer(): Boolean

  // The shared engine, created again after the engine dies. Null while it is not ready.
  fun engine(): TextToSpeech?
}

// What the system voice list says about one voice, without the Android Voice class so JVM tests can cover the mapping.
data class RawVoice(
  val name: String,
  val languageTag: String,
  val quality: Int,
  val notInstalled: Boolean,
  val requiresNetwork: Boolean,
)

object VoiceMapper {
  // Voice.QUALITY_* values.
  private const val QUALITY_HIGH = 400
  private const val QUALITY_VERY_HIGH = 500

  fun quality(androidQuality: Int): String =
    when {
      androidQuality >= QUALITY_VERY_HIGH -> "premium"
      androidQuality >= QUALITY_HIGH -> "enhanced"
      else -> "default"
    }

  // Sorted by locale, then best quality first, then name, so the list is stable between calls.
  fun map(voices: Collection<RawVoice>): List<NativeVoiceDto> =
    voices
      .sortedWith(compareBy({ it.languageTag }, { -it.quality }, { it.name }))
      .map {
        NativeVoiceDto(
          id = it.name,
          name = it.name,
          locale = it.languageTag,
          quality = quality(it.quality),
          needsDownload = it.notInstalled,
          requiresNetwork = it.requiresNetwork,
        )
      }
}

// The system text-to-speech engine and its voices. One engine for the whole module; it is created again after the
// engine process dies.
class EngineVoiceCatalog(private val context: Context) : VoiceCatalog {
  private val main = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var ready = false
  private val waiting = mutableListOf<(List<NativeVoiceDto>?) -> Unit>()
  private var lastVoices: List<NativeVoiceDto>? = null

  // Set by LiveSpeechModule; runs on the main thread when the installed voices differ from the last list sent.
  var onVoicesChanged: (() -> Unit)? = null

  override fun engine(): TextToSpeech? {
    val current = tts
    // A dead engine process makes the voice list null; drop it and start a new one.
    if (current != null && ready && current.voices == null) {
      current.shutdown()
      tts = null
      ready = false
    }
    if (tts == null) create()
    return if (ready) tts else null
  }

  private fun create() {
    var created: TextToSpeech? = null
    created =
      TextToSpeech(context) { status ->
        main.post {
          if (tts !== created) return@post
          if (status == TextToSpeech.SUCCESS) {
            ready = true
            val list = currentVoices()
            waiting.toList().also { waiting.clear() }.forEach { it(list) }
          } else {
            tts = null
            created?.shutdown()
            waiting.toList().also { waiting.clear() }.forEach { it(null) }
          }
        }
      }
    tts = created
  }

  private fun currentVoices(): List<NativeVoiceDto> {
    val voices: Set<Voice> = tts?.voices ?: return emptyList()
    return VoiceMapper.map(
      voices.map {
        RawVoice(
          name = it.name,
          languageTag = it.locale.toLanguageTag(),
          quality = it.quality,
          notInstalled = it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true,
          requiresNetwork = it.isNetworkConnectionRequired,
        )
      }
    )
  }

  // null when the engine is not ready in 3 seconds.
  private fun fetch(onResult: (List<NativeVoiceDto>?) -> Unit) {
    if (engine() != null) {
      onResult(currentVoices())
      return
    }
    var answered = false
    val answer: (List<NativeVoiceDto>?) -> Unit = { list ->
      if (!answered) {
        answered = true
        onResult(list)
      }
    }
    waiting.add(answer)
    main.postDelayed(
      {
        waiting.remove(answer)
        answer(null)
      },
      READY_TIMEOUT_MS,
    )
  }

  override fun voices(onReady: (List<NativeVoiceDto>) -> Unit) =
    fetch { list ->
      if (list != null) lastVoices = list
      onReady(list ?: emptyList())
    }

  // Called when the app comes back to the foreground (after the voice installer, say): tells JS when any voice entry
  // changed. A recreated engine is waited for; a timeout says nothing.
  fun refreshIfChanged() {
    val before = lastVoices ?: return
    fetch { now ->
      if (now != null && VoiceChange.changed(before, now)) {
        lastVoices = now
        onVoicesChanged?.invoke()
      }
    }
  }

  // Module destruction: the engine is released.
  fun shutdown() {
    tts?.shutdown()
    tts = null
    ready = false
    waiting.clear()
  }

  override fun installer(): Boolean {
    val intent = Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
      context.startActivity(intent)
      true
    } catch (e: android.content.ActivityNotFoundException) {
      false
    }
  }

  // Previews a voice outside a session, on the current route (the system default, so speak() is right here).
  fun preview(voiceId: String, locale: String, text: String) {
    val engine = engine() ?: return
    val voice = engine.voices?.firstOrNull { it.name == voiceId } ?: return
    engine.voice = voice
    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "preview")
  }

  private companion object {
    const val READY_TIMEOUT_MS = 3000L
  }
}
