package expo.modules.livespeech

import android.speech.tts.TextToSpeech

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

// Stands in until the voice task makes the catalog real.
// TODO: replace with the engine-backed catalog.
class NoopVoiceCatalog : VoiceCatalog {
  override fun voices(onReady: (List<NativeVoiceDto>) -> Unit) = onReady(emptyList())

  override fun installer(): Boolean = false

  override fun engine(): TextToSpeech? = null
}
