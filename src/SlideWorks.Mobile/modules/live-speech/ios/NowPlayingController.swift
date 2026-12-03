import MediaPlayer
import UIKit

enum RemoteCommand {
  case play, pause, toggle, jumpToLive
}

// Now Playing info and the lock-screen remote commands (contract C8, D42). Artwork is the app icon in V2.
@MainActor
final class NowPlayingController {
  var onCommand: ((RemoteCommand) -> Void)?

  private var title = ""
  private var artist = ""
  private var playing = true
  private var installed: [(MPRemoteCommand, Any)] = []
  private lazy var artwork: MPMediaItemArtwork? = Self.makeArtwork()

  func begin(title: String, artist: String) {
    self.title = title
    self.artist = artist
    playing = true
    installCommands()
    publish()
  }

  func update(title: String?, artist: String?) {
    if let title { self.title = title }
    if let artist { self.artist = artist }
    publish()
  }

  func setPlaying(_ value: Bool) {
    playing = value
    publish()
  }

  func end() {
    for (command, token) in installed {
      command.removeTarget(token)
      command.isEnabled = false
    }
    installed = []
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    MPNowPlayingInfoCenter.default().playbackState = .stopped
  }

  private func publish() {
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: title,
      MPMediaItemPropertyArtist: artist,
      MPNowPlayingInfoPropertyIsLiveStream: true,
      MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    if let artwork { info[MPMediaItemPropertyArtwork] = artwork }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    MPNowPlayingInfoCenter.default().playbackState = playing ? .playing : .paused
  }

  private func installCommands() {
    guard installed.isEmpty else { return }
    let center = MPRemoteCommandCenter.shared()
    let used: [(MPRemoteCommand, RemoteCommand)] = [
      (center.playCommand, .play),
      (center.pauseCommand, .pause),
      (center.togglePlayPauseCommand, .toggle),
      (center.nextTrackCommand, .jumpToLive),
    ]
    for (command, kind) in used {
      command.isEnabled = true
      installed.append((command, command.addTarget(handler: makeHandler(kind))))
    }
    let unused: [MPRemoteCommand] = [
      center.previousTrackCommand, center.skipForwardCommand, center.skipBackwardCommand,
      center.seekForwardCommand, center.seekBackwardCommand, center.changePlaybackPositionCommand,
    ]
    for command in unused { command.isEnabled = false }
  }

  // Remote handlers run on a system thread; hand each one to the main queue, as LiveSpeechModule does.
  private nonisolated func makeHandler(
    _ kind: RemoteCommand
  ) -> (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus {
    return { [weak self] _ in
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.onCommand?(kind) } }
      return .success
    }
  }

  // The app icon from Info.plist's primary icon; nil when it cannot be read (the lock screen then shows no artwork).
  // Built outside the main actor because the system calls the request handler on a background thread.
  private nonisolated static func makeArtwork() -> MPMediaItemArtwork? {
    guard let icons = Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any],
      let primary = icons["CFBundlePrimaryIcon"] as? [String: Any],
      let files = primary["CFBundleIconFiles"] as? [String],
      let name = files.last,
      let image = UIImage(named: name)
    else { return nil }
    return MPMediaItemArtwork(boundsSize: image.size) { _ in image }
  }
}
