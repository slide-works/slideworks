package expo.modules.livespeech

// The playback queue and session: renders each line to PCM with the VoiceCatalog's engine, writes it to the PcmSink on
// one playback thread, and keeps the media session (Now Playing, Pause, Jump to live). Owned by the Android playback
// task. It never builds an AudioTrack or reads a route; that is AudioRoutes behind PcmSink.
//
// Threads: every public call is made on the main thread; the playback thread owns PcmSink.open/write/drain. Events go
// out through `emit` on the main thread.
// TODO: replace the no-op bodies with the real queue and media session.
class ListenPlayback(
  private val sink: PcmSink,
  private val catalog: VoiceCatalog,
  private val emit: (event: String, payload: Map<String, Any?>) -> Unit,
) {
  // Rejects with "not_foreground" or "session_failed". Foreground only.
  fun startSession(title: String, artist: String) = Unit

  fun updateNowPlaying(title: String?, artist: String?) = Unit

  fun enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Boolean) = Unit

  // Stops the current line, drops the queue, then emits remoteCommand { command: "jumpToLive" }.
  fun jumpToLive() = Unit

  fun pause() = Unit

  fun resume() = Unit

  fun endSession() = Unit

  fun previewVoice(voiceId: String, locale: String, text: String) = Unit

  fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = sink.setPlaysOn(choice)
}
