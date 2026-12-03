import Foundation

// Implements AudioSessionPolicy: the .playback / .playAndRecord choices and the route list. Owned by the iOS routing
// task.
// TODO: replace the no-op bodies with the AVAudioSession implementation.
@MainActor
final class AudioRoutes: AudioSessionPolicy {
  var onRouteChange: ((RouteChange) -> Void)?
  var onInterruption: ((Bool, Bool) -> Void)?

  func activate(for choice: PlaysOn) -> PolicyResult { .ok }

  func deactivate() {}

  func currentOutputs() -> [AudioOutputDto] { [] }
}
