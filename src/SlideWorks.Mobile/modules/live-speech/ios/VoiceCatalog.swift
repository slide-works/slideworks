import Foundation

// iOS internal seam (contract C8): the installed voices and the preview. SystemVoiceCatalog implements it.
protocol VoiceCatalog: AnyObject {
  func voices() -> [NativeVoiceDto]
  var onVoicesChanged: (() -> Void)? { get set }
  func preview(id: String, locale: String, text: String)
}
