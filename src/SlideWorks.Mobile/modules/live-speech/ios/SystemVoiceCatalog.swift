import AVFoundation
import Foundation
import UIKit

// The installed AVSpeechSynthesisVoice list (C8 getVoices) and the preview. It never touches AVAudioSession: the preview
// plays on whatever the app's session and route are (outside a session, the system default; with the silent switch on
// that can be silent, see docs/sw-885-device-checks/ios-routes.md).
final class SystemVoiceCatalog: VoiceCatalog {
  var onVoicesChanged: (() -> Void)?

  private let previewer = AVSpeechSynthesizer()
  private var observers: [NSObjectProtocol] = []
  // Identifiers of the last list that was reported, to tell a real change from a notification that changed nothing.
  private var lastIdentifiers: [String]

  init() {
    lastIdentifiers = Self.identifiers()
    let center = NotificationCenter.default
    // iOS 16.4 sends nothing when the guest downloads a voice in Settings (IOS-R7): look again on every return to the
    // foreground. iOS 17 and later also tell the app directly. Both go through the same comparison.
    observers.append(
      center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) {
        [weak self] _ in
        self?.refresh()
      })
    if #available(iOS 17.0, *) {
      observers.append(
        center.addObserver(
          forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in
          self?.refresh()
        })
    }
  }

  deinit {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
  }

  // Reads the list again and emits voicesChanged when its identifiers differ from the last list.
  private func refresh() {
    let now = Self.identifiers()
    guard now != lastIdentifiers else { return }
    lastIdentifiers = now
    onVoicesChanged?()
  }

  private static func identifiers() -> [String] {
    AVSpeechSynthesisVoice.speechVoices().map(\.identifier).sorted()
  }

  func voices() -> [NativeVoiceDto] {
    lastIdentifiers = Self.identifiers()
    return AVSpeechSynthesisVoice.speechVoices()
      .map { voice in
        NativeVoiceDto(
          id: voice.identifier, name: voice.name, locale: voice.language, quality: Self.quality(of: voice),
          needsDownload: false, requiresNetwork: false)
      }
      .sorted { lhs, rhs in
        if lhs.locale != rhs.locale { return lhs.locale < rhs.locale }
        let (l, r) = (Self.rank(lhs.quality), Self.rank(rhs.quality))
        if l != r { return l > r }
        return lhs.name < rhs.name
      }
  }

  func preview(id: String, locale: String, text: String) {
    // Only the exact voice: a gone voice must not be replaced by another one. The list is stale then, so refresh it.
    guard let voice = AVSpeechSynthesisVoice(identifier: id) else {
      lastIdentifiers = Self.identifiers()
      onVoicesChanged?()
      return
    }
    if previewer.isSpeaking { previewer.stopSpeaking(at: .immediate) }
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = voice
    previewer.speak(utterance)
  }

  // premium voices exist from iOS 16; the SDK's three qualities map one to one.
  private static func quality(of voice: AVSpeechSynthesisVoice) -> String {
    switch voice.quality {
    case .premium: return "premium"
    case .enhanced: return "enhanced"
    default: return "default"
    }
  }

  private static func rank(_ quality: String) -> Int {
    switch quality {
    case "premium": return 2
    case "enhanced": return 1
    default: return 0
    }
  }
}
