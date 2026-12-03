package expo.modules.livespeech

// A voice the line names must be found and selected; only a line with no voice uses the locale (C8: never fall back).
object VoiceSelection {
  fun select(voiceId: String?, selectVoice: (String) -> Boolean, selectLocale: () -> Boolean): Boolean =
    if (voiceId != null) selectVoice(voiceId) else selectLocale()
}
