package expo.modules.livespeech

// Implements PcmSink on an AudioTrack with setPreferredDevice (headphones by id) and MODE_IN_COMMUNICATION (earpiece),
// and lists the connected outputs. Owned by the Android routing task.
// TODO: replace the no-op bodies with the AudioTrack implementation.
class AudioRoutes : PcmSink {
  override fun open(format: PcmFormat): Boolean = false

  override fun write(frames: ShortArray, count: Int): Int = -1

  override fun drain(onDone: () -> Unit) = onDone()

  override fun flush() = Unit

  override fun close() = Unit

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = PlaysOnResult.Ok
}
