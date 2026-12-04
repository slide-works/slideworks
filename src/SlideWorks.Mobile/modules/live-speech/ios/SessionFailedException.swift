import ExpoModulesCore

final class SessionFailedException: Exception {
  override var code: String { "session_failed" }
  override var reason: String { "The audio session could not start" }
}
