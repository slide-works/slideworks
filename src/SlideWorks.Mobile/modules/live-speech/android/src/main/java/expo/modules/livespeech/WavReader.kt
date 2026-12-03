package expo.modules.livespeech

import java.io.InputStream

// Reads the 16-bit PCM WAV file that TextToSpeech.synthesizeToFile writes: the header gives the PcmFormat, read() gives
// the sample frames. Throws IllegalArgumentException for anything but 16-bit PCM.
class WavReader(private val input: InputStream) {
  val format: PcmFormat
  private var remainingBytes: Long
  private var carry = -1

  init {
    val riff = readBytes(12)
    require(riff.size == 12 && String(riff, 0, 4, Charsets.US_ASCII) == "RIFF") { "not a WAV file" }
    var fmt: PcmFormat? = null
    var dataBytes = -1L
    while (dataBytes < 0) {
      val head = readBytes(8)
      require(head.size == 8) { "no data chunk" }
      val id = String(head, 0, 4, Charsets.US_ASCII)
      val size = le32(head, 4)
      when (id) {
        "fmt " -> {
          val body = readBytes(size.toInt())
          require(body.size >= 16) { "short fmt chunk" }
          require(le16(body, 0) == 1 && le16(body, 14) == 16) { "not 16-bit PCM" }
          fmt = PcmFormat(sampleRateHz = le32(body, 4).toInt(), channels = le16(body, 2))
          if (size % 2L == 1L) readBytes(1)
        }
        "data" -> dataBytes = size
        else -> skip(size + (size % 2L))
      }
    }
    format = requireNotNull(fmt) { "data before fmt" }
    // A streamed file can carry 0 or 0xFFFFFFFF as the size: read to the end then.
    remainingBytes = if (dataBytes == 0L || dataBytes == 0xFFFFFFFFL) Long.MAX_VALUE else dataBytes
  }

  // Fills frames with samples; returns how many, or -1 at the end. A "frame" here is one 16-bit sample.
  fun read(frames: ShortArray): Int {
    if (remainingBytes <= 0) return -1
    val want = minOf(frames.size.toLong() * 2, remainingBytes).toInt()
    val buffer = ByteArray(want)
    var filled = 0
    if (carry >= 0) {
      buffer[0] = carry.toByte()
      filled = 1
      carry = -1
    }
    while (filled < want) {
      val n = input.read(buffer, filled, want - filled)
      if (n < 0) break
      filled += n
    }
    if (filled == 0) {
      remainingBytes = 0
      return -1
    }
    if (remainingBytes != Long.MAX_VALUE) remainingBytes -= filled
    if (filled % 2 == 1) {
      carry = buffer[filled - 1].toInt() and 0xFF
      filled -= 1
    }
    val count = filled / 2
    for (i in 0 until count) {
      frames[i] = ((buffer[2 * i].toInt() and 0xFF) or (buffer[2 * i + 1].toInt() shl 8)).toShort()
    }
    if (count == 0) return read(frames)
    return count
  }

  private fun readBytes(count: Int): ByteArray {
    val out = ByteArray(count)
    var filled = 0
    while (filled < count) {
      val n = input.read(out, filled, count - filled)
      if (n < 0) break
      filled += n
    }
    return if (filled == count) out else out.copyOf(filled)
  }

  private fun skip(count: Long) {
    var left = count
    while (left > 0) {
      val n = input.skip(left)
      if (n <= 0) {
        if (input.read() < 0) return
        left -= 1
      } else {
        left -= n
      }
    }
  }

  private fun le16(b: ByteArray, at: Int): Int = (b[at].toInt() and 0xFF) or ((b[at + 1].toInt() and 0xFF) shl 8)

  private fun le32(b: ByteArray, at: Int): Long = le16(b, at).toLong() or (le16(b, at + 2).toLong() shl 16)
}
