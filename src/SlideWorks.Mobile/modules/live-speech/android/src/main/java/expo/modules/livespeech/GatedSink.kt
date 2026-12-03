package expo.modules.livespeech

// The sink as one worker (a session's or a preview's) sees it. Once `isLive` is false (the session ended or a new one
// began, the preview was cancelled), open and write refuse and drain does nothing, so a worker that outlives its
// join can never touch the next session's track.
class GatedSink(private val sink: PcmSink, private val isLive: () -> Boolean) : PcmSink {
  override fun open(format: PcmFormat): Boolean = isLive() && sink.open(format)

  override fun write(frames: ShortArray, count: Int): Int = if (isLive()) sink.write(frames, count) else -1

  override fun drain(onDone: () -> Unit) {
    if (isLive()) sink.drain(onDone)
  }

  override fun flush() {
    if (isLive()) sink.flush()
  }

  // Not gated: the worker closes the real sink when it exits, so every session releases its track. Safe because the next
  // sink thread joins this one first, so a late close can never land on the next session's track.
  override fun close() = sink.close()

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult = sink.setPlaysOn(choice)
}
