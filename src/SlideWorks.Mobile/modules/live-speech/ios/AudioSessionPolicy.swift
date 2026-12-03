import Foundation

// iOS internal seam (contract C8): the one place AVAudioSession is touched. AudioRoutes implements it; playback calls
// activate before it starts its engine and never uses AVAudioSession itself.

struct AudioOutputDto: Equatable {
  let id: String
  // "headphones", "loudspeaker" or "earpiece".
  let kind: String
  let name: String

  var asDictionary: [String: Any] { ["id": id, "kind": kind, "name": name] }
}

// The listener's choice, as C5's PlaysOn.
enum PlaysOn: Equatable {
  case automatic
  case loudspeaker
  case earpiece
  case headphones(id: String, name: String)
}

enum PolicyResult: Equatable {
  case ok
  case unavailable
  case needsPermission
  case failed(String)
}

enum RouteChange: Equatable {
  case headphonesOut(name: String, outputsLeft: [AudioOutputDto])
  case outputsChanged([AudioOutputDto])
}

@MainActor
protocol AudioSessionPolicy: AnyObject {
  func activate(for choice: PlaysOn) -> PolicyResult
  func deactivate()
  func currentOutputs() -> [AudioOutputDto]
  var onRouteChange: ((RouteChange) -> Void)? { get set }
  // began, shouldResume.
  var onInterruption: ((Bool, Bool) -> Void)? { get set }
}
