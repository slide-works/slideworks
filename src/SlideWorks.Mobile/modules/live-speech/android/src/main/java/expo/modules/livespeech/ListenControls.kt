package expo.modules.livespeech

// The playback and session calls C8 gives JS. ListenPlayback implements them and they all need the main looper (Media3,
// the MediaSession and PcmSink.setPlaysOn); ListenEntryPoints is how they get there.
interface ListenControls {
  fun startSession(title: String, artist: String)

  fun updateNowPlaying(title: String?, artist: String?)

  fun enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Boolean)

  fun jumpToLive()

  fun pause()

  fun resume()

  fun endSession()

  fun previewVoice(voiceId: String, locale: String, text: String)

  fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult
}
