import ExpoModulesCore

// Why startSession failed (contract C8: the promise rejects with not_foreground or session_failed).
enum ListenPlaybackError: Error {
  case notForeground
  case sessionFailed
}

final class NotForegroundException: Exception {
  override var code: String { "not_foreground" }
  override var reason: String { "The app must be in the foreground to start listening" }
}

final class SessionFailedException: Exception {
  override var code: String { "session_failed" }
  override var reason: String { "The audio session could not start" }
}
