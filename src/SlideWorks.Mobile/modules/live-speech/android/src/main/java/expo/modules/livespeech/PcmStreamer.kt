package expo.modules.livespeech

sealed class StreamResult {
  object Finished : StreamResult()

  object Cancelled : StreamResult()

  data class Failed(val code: String) : StreamResult()
}

// What the playback thread consults between writes.
interface StreamControl {
  // Blocks while paused. False once the line is cancelled (jump to live, end of session): stop writing.
  fun awaitResumed(): Boolean

  fun isCancelled(): Boolean
}

// Writes one rendered line (a WAV) into the PcmSink on the playback thread. Does not drain: the caller drains.
class PcmStreamer(private val sink: PcmSink, private val bufferFrames: Int = 4096) {
  fun stream(wav: WavReader, control: StreamControl, onFirstAudio: () -> Unit): StreamResult {
    if (!sink.open(wav.format)) return StreamResult.Failed("synthesis_failed")
    val buffer = ShortArray(bufferFrames)
    var started = false
    while (true) {
      if (!control.awaitResumed()) return StreamResult.Cancelled
      val count = wav.read(buffer)
      if (count < 0) return StreamResult.Finished
      var pending = buffer
      var left = count
      while (left > 0) {
        val written = sink.write(pending, left)
        if (written < 0) {
          return if (control.isCancelled()) StreamResult.Cancelled else StreamResult.Failed("synthesis_failed")
        }
        if (written == 0) continue
        if (!started) {
          started = true
          onFirstAudio()
        }
        if (written < left) pending = pending.copyOfRange(written, left)
        left -= written
      }
    }
  }
}
