import AVFoundation
import UIKit

// The playback queue and session (contract C8): renders each line with AVSpeechSynthesizer.write into a running
// AVAudioEngine, keeps Now Playing and the remote commands, and reacts to interruptions and route changes. It asks the
// AudioSessionPolicy to activate before it starts the engine and never touches AVAudioSession.
@MainActor
final class ListenPlayback {
  private struct Line {
    let id: String
    let text: String
    let locale: String
    let voiceId: String?
    let rate: Double
  }

  // A manual pause that nobody resumes ends the session after this long, so the engine does not run for ever.
  private static let pausedTooLong: TimeInterval = 10 * 60

  private let policy: AudioSessionPolicy
  private let catalog: VoiceCatalog
  private let emit: (String, [String: Any?]) -> Void
  private let synthesizer = AVSpeechSynthesizer()
  private let audio = ListenAudioEngine()
  private let nowPlaying = NowPlayingController()

  private var active = false
  // True while a session runs: LiveSpeechModule routes route changes here only then (it owns the one route observer).
  var isActive: Bool { active }
  private var paused = false
  private var interrupted = false
  // Set when an interruption ended without shouldResume: the session is activated again when the user resumes.
  private var needsReactivation = false
  private var choice: PlaysOn = .automatic
  private var queue: [Line] = []
  private var current: Line?
  private var lineStarted = false
  // Bumped whenever the current line is abandoned, so late synthesizer and player callbacks do nothing.
  private var generation = 0
  private var pauseTimer: DispatchWorkItem?

  init(policy: AudioSessionPolicy, catalog: VoiceCatalog, emit: @escaping (String, [String: Any?]) -> Void) {
    self.policy = policy
    self.catalog = catalog
    self.emit = emit
    policy.onInterruption = { [weak self] began, shouldResume in
      self?.handleInterruption(began: began, shouldResume: shouldResume)
    }
    audio.onConfigurationChange = { [weak self] in self?.recoverEngine() }
    nowPlaying.onCommand = { [weak self] command in self?.handleRemote(command) }
  }

  // MARK: Session

  func startSession(title: String, artist: String) throws {
    guard UIApplication.shared.applicationState != .background else { throw ListenPlaybackError.notForeground }
    if !active {
      choice = .automatic
      guard policy.activate(for: .automatic) == .ok else { throw ListenPlaybackError.sessionFailed }
      guard audio.start() else {
        policy.deactivate()
        throw ListenPlaybackError.sessionFailed
      }
      active = true
      paused = false
      interrupted = false
    }
    nowPlaying.begin(title: title, artist: artist)
    nowPlaying.setPlaying(!paused)
  }

  func updateNowPlaying(title: String?, artist: String?) {
    guard active else { return }
    nowPlaying.update(title: title, artist: artist)
  }

  func endSession() {
    guard active else { return }
    shutDown()
  }

  private func shutDown() {
    active = false
    paused = false
    interrupted = false
    needsReactivation = false
    cancelPauseTimer()
    abandonCurrent()
    queue.removeAll()
    audio.stop()
    nowPlaying.end()
    policy.deactivate()
  }

  // MARK: Queue

  func enqueue(id: String, text: String, locale: String, voiceId: String?, rate: Double, replaceQueued: Bool) {
    guard active else { return }
    if replaceQueued { queue.removeAll() }
    queue.append(Line(id: id, text: text, locale: locale, voiceId: voiceId, rate: rate))
    startNextLine()
  }

  // Stops the current line, drops the queue, then emits remoteCommand { command: "jumpToLive" }; JS enqueues the
  // newest line next.
  func jumpToLive() {
    guard active else { return }
    abandonCurrent()
    queue.removeAll()
    emit("remoteCommand", ["command": "jumpToLive"])
  }

  func pause() {
    guard active, !paused else { return }
    paused = true
    audio.pause()
    nowPlaying.setPlaying(false)
    startPauseTimer()
  }

  func resume() {
    guard active, paused else { return }
    if needsReactivation {
      guard policy.activate(for: choice) == .ok, audio.start() else {
        endFromSystem()
        return
      }
      needsReactivation = false
    }
    paused = false
    cancelPauseTimer()
    nowPlaying.setPlaying(true)
    if !interrupted { audio.play() }
  }

  func outputs() -> [AudioOutputDto] { policy.currentOutputs() }

  // Before startSession there is no session to change: answer unavailable and change nothing (D48).
  func setPlaysOn(_ requested: PlaysOn) -> PolicyResult {
    guard active else { return .unavailable }
    let result = policy.activate(for: requested)
    if result == .ok { choice = requested }
    return result
  }

  // MARK: Speaking

  private func startNextLine() {
    guard active, !interrupted, current == nil, !queue.isEmpty else { return }
    let line = queue.removeFirst()
    current = line
    speak(line)
  }

  private func speak(_ line: Line) {
    let utterance = AVSpeechUtterance(string: line.text)
    if let voiceId = line.voiceId {
      guard let voice = AVSpeechSynthesisVoice(identifier: voiceId) else {
        fail(line, code: "voice_unavailable")
        return
      }
      utterance.voice = voice
    } else {
      guard let voice = AVSpeechSynthesisVoice(language: line.locale) else {
        fail(line, code: "voice_unavailable")
        return
      }
      utterance.voice = voice
    }
    utterance.rate = Self.utteranceRate(line.rate)
    lineStarted = false
    audio.beginLine()
    let token = generation
    // The callback comes from the synthesizer's own thread: hand each buffer to the main queue, in order.
    synthesizer.write(utterance) { [weak self] buffer in
      DispatchQueue.main.async {
        MainActor.assumeIsolated { self?.received(buffer, for: line, token: token) }
      }
    }
  }

  private func received(_ buffer: AVAudioBuffer, for line: Line, token: Int) {
    guard token == generation, current?.id == line.id else { return }
    guard let pcm = buffer as? AVAudioPCMBuffer else { return }
    if pcm.frameLength == 0 {
      finishRendering(line, token: token)
      return
    }
    if !lineStarted {
      lineStarted = true
      emit("utteranceStart", ["id": line.id])
    }
    guard audio.schedule(pcm) else {
      abandonCurrent()
      fail(line, code: "synthesis_failed")
      return
    }
    if !paused && !interrupted { audio.play() }
  }

  // The synthesizer sent its empty closing buffer: everything is scheduled, the line is done when it has played.
  private func finishRendering(_ line: Line, token: Int) {
    guard lineStarted else {
      fail(line, code: "synthesis_failed")
      return
    }
    audio.scheduleEnd { [weak self] in
      guard let self, token == self.generation else { return }
      self.current = nil
      self.lineStarted = false
      self.emit("utteranceDone", ["id": line.id])
      self.startNextLine()
    }
  }

  private func fail(_ line: Line, code: String) {
    current = nil
    lineStarted = false
    emit("utteranceError", ["id": line.id, "code": code])
    startNextLine()
  }

  // Stops the line being rendered or played and ignores whatever its callbacks still deliver.
  private func abandonCurrent() {
    generation += 1
    current = nil
    lineStarted = false
    synthesizer.stopSpeaking(at: .immediate)
    audio.flush()
    if active && !paused && !interrupted { audio.play() }
  }

  // AVSpeechUtterance.rate runs 0...1 with 0.5 as the default; this maps C8's 0.8-1.5 around it.
  private static func utteranceRate(_ rate: Double) -> Float {
    let clamped = min(max(rate, 0.8), 1.5)
    let mapped = clamped >= 1 ? 0.5 + (clamped - 1) * 0.16 : 0.5 - (1 - clamped) * 0.25
    return Float(min(max(mapped, Double(AVSpeechUtteranceMinimumSpeechRate)), Double(AVSpeechUtteranceMaximumSpeechRate)))
  }

  // MARK: Remote commands, interruptions, routes

  private func handleRemote(_ command: RemoteCommand) {
    guard active else { return }
    switch command {
    case .play:
      resume()
      emit("remoteCommand", ["command": "play"])
    case .pause:
      pause()
      emit("remoteCommand", ["command": "pause"])
    case .toggle:
      if paused {
        resume()
        emit("remoteCommand", ["command": "play"])
      } else {
        pause()
        emit("remoteCommand", ["command": "pause"])
      }
    case .jumpToLive:
      jumpToLive()
    }
  }

  // began: speech stops and the queue is dropped. ended with shouldResume: the session and engine come back and JS
  // enqueues the newest line (it hears the event). Without shouldResume the session stays paused (Now Playing shows
  // paused) until the user resumes.
  private func handleInterruption(began: Bool, shouldResume: Bool) {
    guard active else { return }
    if began {
      interrupted = true
      abandonCurrent()
      queue.removeAll()
      audio.pause()
      emit("interruption", ["type": "began", "shouldResume": false])
      return
    }
    interrupted = false
    queue.removeAll()
    if shouldResume {
      if policy.activate(for: choice) == .ok && audio.start() {
        if !paused { audio.play() }
      } else {
        endFromSystem()
        return
      }
    } else {
      needsReactivation = true
      if !paused {
        paused = true
        nowPlaying.setPlaying(false)
        startPauseTimer()
      }
    }
    emit("interruption", ["type": "ended", "shouldResume": shouldResume])
  }

  // Headphones out pauses while the route is automatic or a headphone choice; a chosen loudspeaker never pauses (D16, D32).
  func handleRouteChange(_ change: RouteChange) {
    switch change {
    case .headphonesOut(let name, let outputsLeft):
      switch choice {
      case .automatic, .headphones: pause()
      case .loudspeaker, .earpiece: break
      }
      emit("headphonesOut", ["output": name, "outputsLeft": outputsLeft.map { $0.asDictionary }])
    case .outputsChanged(let outputs):
      emit("outputsChanged", ["outputs": outputs.map { $0.asDictionary }])
    }
  }

  // The system stopped the engine (route or hardware change): start it again and render the current line afresh.
  private func recoverEngine() {
    guard active, !interrupted, !audio.isRunning else { return }
    let line = current
    generation += 1
    lineStarted = false
    synthesizer.stopSpeaking(at: .immediate)
    guard audio.start() else {
      endFromSystem()
      return
    }
    if !paused { audio.play() }
    if let line { speak(line) }
  }

  private func endFromSystem() {
    shutDown()
    emit("sessionEnded", ["reason": "ended"])
  }

  private func startPauseTimer() {
    cancelPauseTimer()
    let work = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated {
        guard let self, self.active, self.paused else { return }
        self.shutDown()
        self.emit("sessionEnded", ["reason": "pausedTooLong"])
      }
    }
    pauseTimer = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.pausedTooLong, execute: work)
  }

  private func cancelPauseTimer() {
    pauseTimer?.cancel()
    pauseTimer = nil
  }
}
