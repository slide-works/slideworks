package expo.modules.livespeech

import java.io.File

// The text-to-speech engine as SynthesisRenderer needs it. TextToSpeechEngine adapts the Android one; tests give a fake.
interface SynthesisEngine {
  // Selects the line's voice (or its locale) and rate. False when the voice or locale isn't available.
  fun choose(line: QueuedLine): Boolean

  // Progress for the utterance ids passed to synthesize. onEnded covers error and stop.
  fun listen(onDone: (utteranceId: String?) -> Unit, onEnded: (utteranceId: String?) -> Unit)

  // False when the engine refuses the request.
  fun synthesize(text: String, file: File, utteranceId: String): Boolean

  fun stop()
}
