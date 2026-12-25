package expo.modules.livespeech

// One line waiting to be read aloud, as C8's enqueue gives it.
data class QueuedLine(val id: String, val text: String, val locale: String, val voiceId: String?, val rate: Double)

// The lines waiting for the playback thread. Thread-safe: the main thread enqueues and jumps, the playback thread takes.
// `stopCurrent` stops whatever is playing now (flush the sink, stop the engine); `emit` sends a module event.
class LineQueue(
  private val emit: (event: String, payload: Map<String, Any?>) -> Unit,
  private val stopCurrent: () -> Unit,
) {
  private val lock = Object()
  private val waiting = ArrayDeque<QueuedLine>()
  private var current: QueuedLine? = null
  private var cancelled = false
  private var closed = false

  // replaceQueued drops the lines still waiting; the line playing now carries on.
  fun enqueue(line: QueuedLine, replaceQueued: Boolean) {
    synchronized(lock) {
      if (replaceQueued) waiting.clear()
      waiting.addLast(line)
      lock.notifyAll()
    }
  }

  // Blocks until a line is waiting. Null once the queue is closed.
  fun take(): QueuedLine? {
    synchronized(lock) {
      while (waiting.isEmpty() && !closed) lock.wait()
      if (closed) return null
      val line = waiting.removeFirst()
      current = line
      cancelled = false
      return line
    }
  }

  fun finish(line: QueuedLine) {
    synchronized(lock) { if (current === line) current = null }
  }

  fun isCancelled(line: QueuedLine): Boolean = synchronized(lock) { cancelled && current === line }

  // Stops the current line, drops the queue, then tells JS (C8: remoteCommand jumpToLive); JS enqueues the newest line.
  fun jumpToLive() {
    synchronized(lock) {
      waiting.clear()
      if (current != null) cancelled = true
    }
    stopCurrent()
    emit("remoteCommand", mapOf("command" to "jumpToLive"))
  }

  fun close() {
    synchronized(lock) {
      closed = true
      waiting.clear()
      if (current != null) cancelled = true
      lock.notifyAll()
    }
  }

  fun waitingIds(): List<String> = synchronized(lock) { waiting.map { it.id } }
}
