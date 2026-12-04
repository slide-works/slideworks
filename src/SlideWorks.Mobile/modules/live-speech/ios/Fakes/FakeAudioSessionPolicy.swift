#if DEBUG
import Foundation

// An AudioSessionPolicy for tests: records every activation, answers the result it is given and lets a test fire route
// changes and interruptions.
@MainActor
final class FakeAudioSessionPolicy: AudioSessionPolicy {
  var onRouteChange: ((RouteChange) -> Void)?
  var onInterruption: ((Bool, Bool) -> Void)?

  var result: PolicyResult = .ok
  var outputs: [AudioOutputDto] = []
  private(set) var activations: [PlaysOn] = []
  private(set) var deactivations = 0

  func activate(for choice: PlaysOn) -> PolicyResult {
    activations.append(choice)
    return result
  }

  func deactivate() { deactivations += 1 }

  func currentOutputs() -> [AudioOutputDto] { outputs }

  func fire(_ change: RouteChange) { onRouteChange?(change) }

  func interrupt(began: Bool, shouldResume: Bool) { onInterruption?(began, shouldResume) }
}
#endif
