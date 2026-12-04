#if DEBUG
import Foundation

// A VoiceCatalog for tests: answers the voices it is given and records previews.
final class FakeVoiceCatalog: VoiceCatalog {
  var available: [NativeVoiceDto] = []
  var onVoicesChanged: (() -> Void)?
  private(set) var previews: [(id: String, locale: String, text: String)] = []

  func voices() -> [NativeVoiceDto] { available }

  func preview(id: String, locale: String, text: String) {
    previews.append((id: id, locale: locale, text: text))
  }

  func change(_ voices: [NativeVoiceDto]) {
    available = voices
    onVoicesChanged?()
  }
}
#endif
