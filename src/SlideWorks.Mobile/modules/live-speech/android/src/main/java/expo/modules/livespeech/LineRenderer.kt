package expo.modules.livespeech

// Renders a line to a WAV file. TtsRenderer is the engine-backed one; tests give a fake.
interface LineRenderer {
  fun render(line: QueuedLine): RenderResult

  fun stop()
}
