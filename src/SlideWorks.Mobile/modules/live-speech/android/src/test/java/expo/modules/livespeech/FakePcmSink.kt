package expo.modules.livespeech

// A PcmSink for JVM tests: records what is written, can refuse open(), and answers -1 from write() after flush() until
// the next open(), as the real sink does. drain() calls onDone at once, on the caller's thread.
class FakePcmSink(var canOpen: Boolean = true) : PcmSink {
  val opened = mutableListOf<PcmFormat>()
  val frames = mutableListOf<Short>()
  var flushCount = 0
  var closeCount = 0
  var playsOn: PlaysOnChoice = PlaysOnChoice.Automatic
  var playsOnResult: PlaysOnResult = PlaysOnResult.Ok

  private var flushed = false

  override fun open(format: PcmFormat): Boolean {
    if (!canOpen) return false
    opened.add(format)
    flushed = false
    return true
  }

  override fun write(frames: ShortArray, count: Int): Int {
    if (flushed) return -1
    for (i in 0 until count) this.frames.add(frames[i])
    return count
  }

  override fun drain(onDone: () -> Unit) = onDone()

  override fun flush() {
    flushCount++
    flushed = true
  }

  override fun close() {
    closeCount++
  }

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult {
    if (playsOnResult == PlaysOnResult.Ok) playsOn = choice
    return playsOnResult
  }
}
