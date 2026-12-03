// Why startSession failed (contract C8: the promise rejects with not_foreground or session_failed).
enum ListenPlaybackError: Error {
  case notForeground
  case sessionFailed
}
