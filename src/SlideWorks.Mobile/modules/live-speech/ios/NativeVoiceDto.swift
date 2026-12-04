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
