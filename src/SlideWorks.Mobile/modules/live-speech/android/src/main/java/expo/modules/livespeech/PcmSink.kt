package expo.modules.livespeech

// Android internal seam (contract C8): where text-to-speech audio goes. Playback renders speech to PCM and writes it
// here; AudioRoutes implements it on an AudioTrack. The two never touch each other's files.
//
// Lifecycle: open -> write* -> drain -> (open again per line, or keep it open) -> close at endSession.

enum class PcmEncoding { PCM_16BIT }

data class PcmFormat(
  val sampleRateHz: Int,
  val channels: Int = 1,
  val encoding: PcmEncoding = PcmEncoding.PCM_16BIT,
)

// The listener's choice, as C5's PlaysOn: headphones carry the output id from getOutputs().
sealed class PlaysOnChoice {
  object Automatic : PlaysOnChoice()

  object Loudspeaker : PlaysOnChoice()

  object Earpiece : PlaysOnChoice()

  data class Headphones(val id: String, val name: String) : PlaysOnChoice()
}

enum class PlaysOnResult { Ok, Unavailable }

interface PcmSink {
  // False when no device can play this format. Playback thread.
  fun open(format: PcmFormat): Boolean

  // Blocking. Called only on the playback thread. Returns the frames written (at most count), or -1 after flush() or a
  // failure.
  fun write(frames: ShortArray, count: Int): Int

  // Calls onDone on the playback thread once everything written has played.
  fun drain(onDone: () -> Unit)

  // Drops unplayed audio now. Any thread.
  fun flush()

  fun close()

  // Main thread. Applies to the next open and to the open track.
  fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult
}
