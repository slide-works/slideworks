import ExpoModulesCore

final class NotForegroundException: Exception {
  override var code: String { "not_foreground" }
  override var reason: String { "The app must be in the foreground to start listening" }
}
