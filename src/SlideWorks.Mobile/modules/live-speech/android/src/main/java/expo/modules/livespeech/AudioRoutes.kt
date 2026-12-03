package expo.modules.livespeech

// Implements PcmSink on an AudioTrack with setPreferredDevice (headphones by id) and MODE_IN_COMMUNICATION (earpiece),
// and lists the connected outputs. Owned by the Android routing task.
// TODO: replace the no-op bodies with the AudioTrack implementation.
// Mirrors C8's AudioOutput. kind is "headphones", "loudspeaker" or "earpiece".
data class AudioOutputDto(val id: String, val kind: String, val name: String) {
  fun toMap(): Map<String, Any> = mapOf("id" to id, "kind" to kind, "name" to name)
}

// The routing half of the seam that the module reads: the connected outputs, as C8's getOutputs().
interface AudioOutputs {
  fun outputs(): List<AudioOutputDto>
}

// What LiveSpeechModule's getOutputs returns: whatever the seam lists, mapped to the contract's keys.
fun outputMaps(source: AudioOutputs): List<Map<String, Any>> = source.outputs().map { it.toMap() }

class AudioRoutes : PcmSink, AudioOutputs {
  // TODO: list the connected outputs.
  override fun outputs(): List<AudioOutputDto> = emptyList()

  override fun open(format: PcmFormat): Boolean = false

  override fun write(frames: ShortArray, count: Int): Int = -1

  override fun drain(onDone: () -> Unit) = onDone()

  override fun flush() = Unit

  override fun close() = Unit

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = PlaysOnResult.Ok
}
