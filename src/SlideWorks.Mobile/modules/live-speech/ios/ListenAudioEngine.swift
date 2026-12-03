import AVFoundation

// The audio engine that stays running between lines (contract C8). Speech buffers are converted to one fixed format so
// the player node is connected once and never reconfigured while it plays. It never touches AVAudioSession: the
// AudioSessionPolicy owns that.
@MainActor
final class ListenAudioEngine {
  // Mono Float32 at 44.1 kHz; AVSpeechSynthesizer's own buffer format varies by voice.
  static let format = AVAudioFormat(
    commonFormat: .pcmFormatFloat32, sampleRate: 44_100, channels: 1, interleaved: false)!

  // Called after the system reconfigured or stopped the engine (route change, media services reset).
  var onConfigurationChange: (() -> Void)?

  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private var wired = false
  private var converter: AVAudioConverter?
  private var observer: NSObjectProtocol?

  init() {
    observer = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
    ) { [weak self] _ in
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.onConfigurationChange?() } }
    }
  }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
  }

  var isRunning: Bool { engine.isRunning }

  // Starts the engine (the session is already active). False when it cannot start.
  func start() -> Bool {
    if !wired {
      engine.attach(player)
      engine.connect(player, to: engine.mainMixerNode, format: Self.format)
      wired = true
    }
    if engine.isRunning { return true }
    engine.prepare()
    do {
      try engine.start()
      return true
    } catch {
      return false
    }
  }

  func stop() {
    player.stop()
    engine.stop()
  }

  // Forgets the sample-rate converter of the previous line.
  func beginLine() { converter = nil }

  func play() {
    guard engine.isRunning, !player.isPlaying else { return }
    player.play()
  }

  func pause() {
    if player.isPlaying { player.pause() }
  }

  // Drops everything scheduled and not yet played. Stopping the node fires its pending completions, which the caller
  // ignores through its generation counter.
  func flush() { player.stop() }

  // Converts a synthesizer buffer and schedules it. False when it could not be converted.
  func schedule(_ input: AVAudioPCMBuffer) -> Bool {
    guard let buffer = convert(input) else { return false }
    player.scheduleBuffer(buffer, completionHandler: nil)
    return true
  }

  // Calls `onPlayed` (on the main queue) once everything scheduled before it has played out.
  func scheduleEnd(onPlayed: @escaping @MainActor () -> Void) {
    guard let silence = AVAudioPCMBuffer(pcmFormat: Self.format, frameCapacity: 1) else {
      onPlayed()
      return
    }
    silence.frameLength = 1
    silence.floatChannelData?[0][0] = 0
    player.scheduleBuffer(silence, completionCallbackType: .dataPlayedBack) { _ in
      DispatchQueue.main.async { MainActor.assumeIsolated(onPlayed) }
    }
  }

  private func convert(_ input: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    let target = Self.format
    if input.format == target { return input }
    if converter == nil || converter?.inputFormat != input.format {
      converter = AVAudioConverter(from: input.format, to: target)
    }
    guard let converter else { return nil }
    let ratio = target.sampleRate / input.format.sampleRate
    let capacity = AVAudioFrameCount((Double(input.frameLength) * ratio).rounded(.up)) + 64
    guard let output = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: capacity) else { return nil }
    var supplied = false
    var failure: NSError?
    let status = converter.convert(to: output, error: &failure) { _, inputStatus in
      if supplied {
        inputStatus.pointee = .noDataNow
        return nil
      }
      supplied = true
      inputStatus.pointee = .haveData
      return input
    }
    return status == .error ? nil : output
  }
}
