import Foundation

// Mirrors C8's NativeVoice. quality is "default", "enhanced" or "premium".
struct NativeVoiceDto: Equatable {
  let id: String
  let name: String
  let locale: String
  let quality: String
  let needsDownload: Bool
  let requiresNetwork: Bool

  var asDictionary: [String: Any] {
    [
      "id": id, "name": name, "locale": locale, "quality": quality,
      "needsDownload": needsDownload, "requiresNetwork": requiresNetwork,
    ]
  }
}

// iOS internal seam (contract C8): the installed voices and the preview.
protocol VoiceCatalog: AnyObject {
  func voices() -> [NativeVoiceDto]
  var onVoicesChanged: (() -> Void)? { get set }
  func preview(id: String, locale: String, text: String)
}

// Stands in until the voice task makes the catalog real.
// TODO: replace with the AVSpeechSynthesisVoice-backed catalog.
final class NoopVoiceCatalog: VoiceCatalog {
  var onVoicesChanged: (() -> Void)?

  func voices() -> [NativeVoiceDto] { [] }

  func preview(id: String, locale: String, text: String) {}
}
