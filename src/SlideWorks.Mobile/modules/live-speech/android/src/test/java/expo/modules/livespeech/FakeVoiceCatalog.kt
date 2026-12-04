package expo.modules.livespeech

import android.speech.tts.TextToSpeech

// A VoiceCatalog for JVM tests: answers the voices it is given, at once, and has no engine.
class FakeVoiceCatalog(var available: List<NativeVoiceDto> = emptyList(), var hasInstaller: Boolean = true) :
  VoiceCatalog {
  var installerOpened = 0

  override fun voices(onReady: (List<NativeVoiceDto>) -> Unit) = onReady(available)

  override fun installer(): Boolean {
    if (hasInstaller) installerOpened++
    return hasInstaller
  }

  override fun engine(): TextToSpeech? = null
}
