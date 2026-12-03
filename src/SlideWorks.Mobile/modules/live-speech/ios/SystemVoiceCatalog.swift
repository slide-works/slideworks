import AVFoundation
import Foundation

// The installed AVSpeechSynthesisVoice list (C8 getVoices) and the preview. It never touches AVAudioSession: the preview
// plays on whatever the app's session and route are (outside a session, the system default; with the silent switch on
// that can be silent, see docs/sw-885-device-checks/ios-routes.md).
final class SystemVoiceCatalog: VoiceCatalog {
  var onVoicesChanged: (() -> Void)?

  private let previewer = AVSpeechSynthesizer()
  private var observer: NSObjectProtocol?

  init() {
    // iOS 17 and later tell the app when the guest adds or removes a voice in Settings (IOS-R7).
    if #available(iOS 17.0, *) {
      observer = NotificationCenter.default.addObserver(
        forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main
      ) { [weak self] _ in
        self?.onVoicesChanged?()
      }
    }
  }

  deinit {
    if let observer { NotificationCenter.default.removeObserver(observer) }
  }

  func voices() -> [NativeVoiceDto] {
    AVSpeechSynthesisVoice.speechVoices()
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
    guard let voice = AVSpeechSynthesisVoice(identifier: id) ?? AVSpeechSynthesisVoice(language: locale) else { return }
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
