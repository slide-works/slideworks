import Foundation

// The playback queue and session: speaks each line with AVSpeechSynthesizer, keeps Now Playing and the remote commands.
// Owned by the iOS playback task. It asks the AudioSessionPolicy to activate before it starts and never touches
// AVAudioSession.
// TODO: replace the no-op bodies with the real queue.
@MainActor
final class ListenPlayback {
  private let policy: AudioSessionPolicy
  private let catalog: VoiceCatalog
  private let emit: (String, [String: Any?]) -> Void

  init(policy: AudioSessionPolicy, catalog: VoiceCatalog, emit: @escaping (String, [String: Any?]) -> Void) {
    self.policy = policy
    self.catalog = catalog
    self.emit = emit
  }

  func startSession(title: String, artist: String) {}

  func updateNowPlaying(title: String?, artist: String?) {}

  func enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Bool) {}

  // Stops the current line, drops the queue, then emits remoteCommand { command: "jumpToLive" }.
  func jumpToLive() {}

  func pause() {}

  func resume() {}

  func endSession() { policy.deactivate() }

  func outputs() -> [AudioOutputDto] { policy.currentOutputs() }

  func setPlaysOn(_ choice: PlaysOn) -> PolicyResult { policy.activate(for: choice) }
}
