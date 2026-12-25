package expo.modules.livespeech

// Renders a line to a WAV file. TtsRenderer is the engine-backed one; tests give a fake.
interface LineRenderer {
  // The cancellation token: capture it when the worker takes the line (before anything else), pass it to render. A
  // stop() after the capture cancels that render, wherever it is.
  fun token(): Long

  fun render(line: QueuedLine, token: Long): RenderResult

  // Stops a line being rendered now (jump to live, end of session). Any thread.
  fun stop()
}
