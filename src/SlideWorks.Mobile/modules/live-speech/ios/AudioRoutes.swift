import AVFoundation
import AVKit
import UIKit

// Implements AudioSessionPolicy (contract C8): the only code that touches AVAudioSession.
//
// Policy, by the listener's choice:
// - Automatic, the current headphones, and Loudspeaker with no headphones in: .playback, mode .spokenAudio, not
//   mixable, override .none. No microphone.
// - Loudspeaker while headphones are in: .playAndRecord, override .speaker.
// - Earpiece: .playAndRecord, no defaultToSpeaker, override .none.
// Both .playAndRecord cases need record permission: until it is granted activate answers .needsPermission and leaves
// the session as it was. Leaving them restores .playback with override .none. deactivate ends the session with
// .notifyOthersOnDeactivation. The app never records: no input node is used anywhere.
@MainActor
final class AudioRoutes: AudioSessionPolicy {
  var onRouteChange: ((RouteChange) -> Void)?
  var onInterruption: ((Bool, Bool) -> Void)?

  private let session = AVAudioSession.sharedInstance()
  // True while .playAndRecord with overrideOutputAudioPort(.speaker) is in force.
  private var overriding = false
  // While the speaker override hides the headphones from currentRoute, the headphones that were in when it began.
  private var headphonesBehindOverride: AudioOutputDto?
  private var picker: AVRoutePickerView?

  init() {
    observeRouteChanges()
    observeInterruptions()
  }

  // MARK: AudioSessionPolicy

  func activate(for choice: PlaysOn) -> PolicyResult {
    switch choice {
    case .automatic:
      return applyPlayback()
    case .headphones(let id, _):
      guard connectedHeadphones().contains(where: { $0.id == id }) else { return .unavailable }
      return applyPlayback()
    case .loudspeaker:
      if connectedHeadphones().isEmpty { return applyPlayback() }
      return applyRecordCategory(override: .speaker)
    case .earpiece:
      return applyRecordCategory(override: .none)
    }
  }

  func deactivate() {
    // Nothing useful can be done when teardown fails: the next activate sets the whole policy again.
    do {
      if session.category == .playAndRecord { try session.overrideOutputAudioPort(.none) }
      try session.setActive(false, options: .notifyOthersOnDeactivation)
      try session.setCategory(.playback, mode: .spokenAudio, options: [])
    } catch {
      return
    }
    overriding = false
    headphonesBehindOverride = nil
  }

  func currentOutputs() -> [AudioOutputDto] {
    var seen = Set<String>()
    return session.currentRoute.outputs.compactMap(Self.output(from:)).filter { seen.insert($0.id).inserted }
  }

  // MARK: Policy steps

  private func applyPlayback() -> PolicyResult {
    do {
      if session.category == .playAndRecord { try session.overrideOutputAudioPort(.none) }
      try session.setCategory(.playback, mode: .spokenAudio, options: [])
      try session.setActive(true)
    } catch {
      return .failed(String(describing: error))
    }
    overriding = false
    headphonesBehindOverride = nil
    return .ok
  }

  private func applyRecordCategory(override port: AVAudioSession.PortOverride) -> PolicyResult {
    guard recordPermission() == .granted else { return .needsPermission }
    // The override hides the headphones from currentRoute, so remember them before it begins.
    let headphones = connectedHeadphones().first
    do {
      try session.setCategory(.playAndRecord, mode: .spokenAudio, options: [])
      try session.setActive(true)
      try session.overrideOutputAudioPort(port)
    } catch {
      return .failed(String(describing: error))
    }
    overriding = port == .speaker
    headphonesBehindOverride = overriding ? headphones : nil
    return .ok
  }

  private func connectedHeadphones() -> [AudioOutputDto] {
    var found = currentOutputs().filter { $0.kind == "headphones" }
    if overriding, let behind = headphonesBehindOverride, !found.contains(where: { $0.id == behind.id }) {
      found.append(behind)
    }
    return found
  }

  // MARK: Microphone permission (Earpiece and Loudspeaker with headphones in)

  enum Permission: Equatable {
    case granted, undetermined, denied
  }

  func recordPermission() -> Permission {
    if #available(iOS 17.0, *) {
      switch AVAudioApplication.shared.recordPermission {
      case .granted: return .granted
      case .denied: return .denied
      default: return .undetermined
      }
    }
    switch session.recordPermission {
    case .granted: return .granted
    case .denied: return .denied
    default: return .undetermined
    }
  }

  // "granted", "undetermined" or "denied": C8 earpiecePermission.
  func earpiecePermission() -> String {
    switch recordPermission() {
    case .granted: return "granted"
    case .denied: return "denied"
    case .undetermined: return "undetermined"
    }
  }

  // Shows the system microphone prompt when it is undetermined; otherwise answers at once. done runs on the main queue.
  func requestEarpiecePermission(_ done: @escaping (Bool) -> Void) {
    let finish: (Bool) -> Void = { granted in DispatchQueue.main.async { done(granted) } }
    if #available(iOS 17.0, *) {
      AVAudioApplication.requestRecordPermission(completionHandler: finish)
    } else {
      session.requestRecordPermission(finish)
    }
  }

  // MARK: System route picker (C8 showRoutePicker)

  // AVRoutePickerView has no way to be presented without its own button, so a hidden one is attached to the window and
  // its button is tapped.
  func showRoutePicker() {
    guard let window = UIApplication.shared.connectedScenes
      .compactMap({ $0 as? UIWindowScene }).flatMap({ $0.windows }).first(where: { $0.isKeyWindow })
    else { return }
    picker?.removeFromSuperview()
    let view = AVRoutePickerView(frame: .zero)
    view.alpha = 0.01
    window.addSubview(view)
    picker = view
    view.subviews.compactMap { $0 as? UIButton }.first?.sendActions(for: .touchUpInside)
  }

  // MARK: Observers

  private func observeRouteChanges() {
    NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil
    ) { [weak self] note in
      let reasonRaw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
      let previous = note.userInfo?[AVAudioSessionRouteChangePreviousRouteKey] as? AVAudioSessionRouteDescription
      DispatchQueue.main.async {
        MainActor.assumeIsolated { self?.handleRouteChange(reasonRaw: reasonRaw, previous: previous) }
      }
    }
  }

  private func observeInterruptions() {
    NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: nil
    ) { [weak self] note in
      let typeRaw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
      let optionsRaw = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
      DispatchQueue.main.async {
        MainActor.assumeIsolated { self?.handleInterruption(typeRaw: typeRaw, optionsRaw: optionsRaw) }
      }
    }
  }

  private func handleInterruption(typeRaw: UInt?, optionsRaw: UInt) {
    guard let typeRaw, let type = AVAudioSession.InterruptionType(rawValue: typeRaw) else { return }
    switch type {
    case .began:
      onInterruption?(true, false)
    case .ended:
      let shouldResume = AVAudioSession.InterruptionOptions(rawValue: optionsRaw).contains(.shouldResume)
      onInterruption?(false, shouldResume)
    @unknown default:
      break
    }
  }

  // oldDeviceUnavailable with headphones in the previous route: headphonesOut. Anything else: outputsChanged.
  private func handleRouteChange(reasonRaw: UInt?, previous: AVAudioSessionRouteDescription?) {
    let reason = reasonRaw.flatMap(AVAudioSession.RouteChangeReason.init(rawValue:))
    guard reason == .oldDeviceUnavailable, let gone = headphonesLost(previous: previous) else {
      onRouteChange?(.outputsChanged(currentOutputs()))
      return
    }
    // The headphones the speaker override was sitting over are gone: Loudspeaker without headphones is .playback.
    if overriding {
      _ = applyPlayback()
    }
    onRouteChange?(.headphonesOut(name: gone.name, outputsLeft: outputsLeft()))
  }

  private func headphonesLost(previous: AVAudioSessionRouteDescription?) -> AudioOutputDto? {
    if let lost = previous?.outputs.compactMap(Self.output(from:)).first(where: { $0.kind == "headphones" }) {
      return lost
    }
    return overriding ? headphonesBehindOverride : nil
  }

  // What the listener can still choose after headphones go: the route now, plus the phone's own outputs.
  private func outputsLeft() -> [AudioOutputDto] {
    var outputs = currentOutputs()
    if !outputs.contains(where: { $0.kind == "loudspeaker" }) {
      outputs.append(AudioOutputDto(id: "loudspeaker", kind: "loudspeaker", name: "Loudspeaker"))
    }
    if UIDevice.current.userInterfaceIdiom == .phone, !outputs.contains(where: { $0.kind == "earpiece" }) {
      outputs.append(AudioOutputDto(id: "earpiece", kind: "earpiece", name: "Earpiece"))
    }
    return outputs
  }

  // MARK: Port mapping

  // Built-in speaker and receiver are the loudspeaker and the earpiece; every other output port is "headphones".
  private static func output(from port: AVAudioSessionPortDescription) -> AudioOutputDto? {
    switch port.portType {
    case .builtInSpeaker:
      return AudioOutputDto(id: "loudspeaker", kind: "loudspeaker", name: "Loudspeaker")
    case .builtInReceiver:
      return AudioOutputDto(id: "earpiece", kind: "earpiece", name: "Earpiece")
    case .headphones, .bluetoothA2DP, .bluetoothHFP, .bluetoothLE, .usbAudio, .airPlay, .carAudio, .lineOut, .HDMI:
      return AudioOutputDto(id: port.uid, kind: "headphones", name: port.portName)
    default:
      return nil
    }
  }
}
