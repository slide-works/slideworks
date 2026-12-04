package expo.modules.livespeech

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper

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

// Implements PcmSink on an AudioTrack (USAGE_MEDIA, CONTENT_TYPE_SPEECH) with setPreferredDevice for a named headphone
// or the loudspeaker, and MODE_IN_COMMUNICATION plus the earpiece device for Earpiece. Lists the connected outputs and
// reports pull-outs. Owned by the Android routing task; playback never builds an AudioTrack or reads a route.
//
// Threads: open, write and drain run on the playback thread, flush on any thread, setPlaysOn and the listeners on the
// main thread.
class AudioRoutes(private val context: Context) : PcmSink, AudioOutputs {
  private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val main = Handler(Looper.getMainLooper())
  private val trackLock = Any()
  private var track: AudioTrack? = null

  @Volatile private var flushed = false

  @Volatile private var choice: PlaysOnChoice = PlaysOnChoice.Automatic
  // Frames (one sample per channel) handed to the track since open, which is what playbackHeadPosition counts.
  private var framesWritten = 0L
  private var channels = 1
  private var savedMode: Int? = null
  private var focusRequest: AudioFocusRequest? = null
  private var tracker: OutputTracker? = null
  private var watching = false
  private var deviceCallback: AudioDeviceCallback? = null
  private var noisyReceiver: BroadcastReceiver? = null

  // Set by LiveSpeechModule. Both run on the main thread.
  var onHeadphonesOut: ((output: String, outputsLeft: List<AudioOutputDto>) -> Unit)? = null
  var onOutputsChanged: ((outputs: List<AudioOutputDto>) -> Unit)? = null
  var sessionActive: () -> Boolean = { false }
  var onInterruption: ((began: Boolean, shouldResume: Boolean) -> Unit)? = null

  private val speechAttributes =
    AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()

  // 33+: the devices that can play speech with these attributes. That list leaves out the earpiece, which is not a
  // media output, so it is added from the full list: Earpiece is a choice the listener has on a phone.
  private fun devices(): List<AudioDeviceInfo> {
    val all = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()
    if (Build.VERSION.SDK_INT < 33) return all
    val forSpeech = audioManager.getAudioDevicesForAttributes(speechAttributes).filter { it.isSink }
    return forSpeech + all.filter { it.type == DeviceKinds.BUILTIN_EARPIECE && forSpeech.none { f -> f.id == it.id } }
  }

  private fun raw(): List<RawDevice> = devices().map { RawDevice(it.id, it.type, it.productName.toString(), it.address) }

  override fun outputs(): List<AudioOutputDto> = OutputList.from(raw())

  // Starts listening for pull-outs, once. Called by the module when it is created.
  fun watch() {
    if (watching) return
    watching = true
    val made =
      OutputTracker(
        outputs(),
        { choice },
        { name, left -> onHeadphonesOut?.invoke(name, left) },
        { o -> onOutputsChanged?.invoke(o) },
        { sessionActive() },
      )
    tracker = made
    val callback =
      object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
          made.onDevicesChanged(outputs())
        }

        // The removed devices are taken out of the list even when it has not caught up: their identities are exact.
        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
          val gone = removedDevices.map { it.id }.toSet()
          made.onDevicesChanged(OutputList.from(raw().filter { it.id !in gone }))
        }
      }
    val receiver =
      object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
          made.onBecomingNoisy(outputs())
        }
      }
    deviceCallback = callback
    noisyReceiver = receiver
    audioManager.registerAudioDeviceCallback(callback, main)
    context.registerReceiver(receiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
  }

  // Module destruction: stop listening, so a recreated module does not double every event.
  fun stop() {
    deviceCallback?.let { audioManager.unregisterAudioDeviceCallback(it) }
    noisyReceiver?.let { context.unregisterReceiver(it) }
    deviceCallback = null
    noisyReceiver = null
    tracker = null
    watching = false
  }

  override fun open(format: PcmFormat): Boolean {
    close()
    val mask = if (format.channels == 1) AudioFormat.CHANNEL_OUT_MONO else AudioFormat.CHANNEL_OUT_STEREO
    val min = AudioTrack.getMinBufferSize(format.sampleRateHz, mask, AudioFormat.ENCODING_PCM_16BIT)
    if (min <= 0) return false
    // Half a second of audio at least, so a slow synthesis chunk does not underrun.
    val bytes = maxOf(min, format.sampleRateHz * format.channels)
    val built =
      try {
        AudioTrack.Builder()
          .setAudioAttributes(speechAttributes)
          .setAudioFormat(
            AudioFormat.Builder()
              .setSampleRate(format.sampleRateHz)
              .setChannelMask(mask)
              .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
              .build()
          )
          .setBufferSizeInBytes(bytes)
          .setTransferMode(AudioTrack.MODE_STREAM)
          .build()
      } catch (e: UnsupportedOperationException) {
        return false
      } catch (e: IllegalArgumentException) {
        return false
      }
    if (built.state != AudioTrack.STATE_INITIALIZED) {
      built.release()
      return false
    }
    flushed = false
    framesWritten = 0
    channels = format.channels
    if (!applyMode(choice) || !applyDevice(built, choice)) {
      built.release()
      restoreMode()
      return false
    }
    // Another app holding focus it won't give up (a call, say): nothing plays over it.
    if (!requestFocus()) {
      built.release()
      restoreMode()
      return false
    }
    synchronized(trackLock) { track = built }
    built.play()
    return true
  }

  override fun write(frames: ShortArray, count: Int): Int {
    val t = synchronized(trackLock) { track } ?: return -1
    var done = 0
    while (done < count) {
      if (flushed) return -1
      val n = t.write(frames, done, count - done)
      if (n < 0) return -1
      done += n
    }
    if (flushed) return -1
    framesWritten += done / channels
    return done
  }

  // Waits on the playback thread until the head has passed everything written, then calls onDone there. A flush or a
  // close ends the wait without calling it: the audio was dropped, not played.
  override fun drain(onDone: () -> Unit) {
    val t = synchronized(trackLock) { track } ?: return
    val target = framesWritten
    while (!flushed && synchronized(trackLock) { track } === t) {
      if ((t.playbackHeadPosition.toLong() and 0xFFFFFFFFL) >= target) {
        onDone()
        return
      }
      Thread.sleep(DRAIN_POLL_MS)
    }
  }

  override fun flush() {
    flushed = true
    val t = synchronized(trackLock) { track } ?: return
    try {
      // Pause first: flush only drops audio on a track that is not playing, and it frees a blocked write.
      t.pause()
      t.flush()
    } catch (e: IllegalStateException) {
      // The track was released at the same moment by close(); nothing is left to drop.
    }
  }

  override fun close() {
    val t = synchronized(trackLock) { track.also { track = null } }
    if (t != null) {
      flushed = true
      try {
        t.stop()
      } catch (e: IllegalStateException) {
        // Already stopped.
      }
      t.release()
    }
    abandonFocus()
    restoreMode()
  }

  override fun setPlaysOn(choice: PlaysOnChoice): PlaysOnResult {
    if (resolve(choice, raw()) == null && choice !is PlaysOnChoice.Automatic) return PlaysOnResult.Unavailable
    val t = synchronized(trackLock) { track }
    if (t == null) {
      this.choice = choice
      return PlaysOnResult.Ok
    }
    return RouteSwitch.switchTo(this.choice, choice) { c ->
      this.choice = c
      applyMode(c) && applyDevice(t, c)
    }
  }

  // The device a choice plays on: null means "no preference" for Automatic, and "not here" for the others.
  private fun resolve(c: PlaysOnChoice, all: List<RawDevice>): RawDevice? =
    when (c) {
      is PlaysOnChoice.Automatic -> null
      is PlaysOnChoice.Loudspeaker -> all.firstOrNull { it.type == DeviceKinds.BUILTIN_SPEAKER }
      is PlaysOnChoice.Earpiece -> all.firstOrNull { it.type == DeviceKinds.BUILTIN_EARPIECE }
      is PlaysOnChoice.Headphones ->
        all.firstOrNull { it.id.toString() == c.id && DeviceKinds.classify(it.type) == "headphones" }
    }

  // False when Android refuses the preferred device.
  private fun applyDevice(t: AudioTrack, c: PlaysOnChoice): Boolean {
    val wanted = resolve(c, raw())?.id
    if (wanted == null) return if (c is PlaysOnChoice.Automatic) t.setPreferredDevice(null) else false
    val device = devices().firstOrNull { it.id == wanted } ?: return false
    return t.setPreferredDevice(device)
  }

  // Earpiece plays through the communication path: MODE_IN_COMMUNICATION and the earpiece as communication device.
  // Every other choice leaves it. The previous mode is put back by restoreMode(). False when Android refuses.
  private fun applyMode(c: PlaysOnChoice): Boolean {
    if (c !is PlaysOnChoice.Earpiece) {
      restoreMode()
      return true
    }
    if (savedMode == null) savedMode = audioManager.mode
    audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
    // Before API 31 the communication mode alone sends sound to the earpiece.
    if (Build.VERSION.SDK_INT < 31) return true
    val earpiece = devices().firstOrNull { it.type == DeviceKinds.BUILTIN_EARPIECE } ?: return false
    return audioManager.setCommunicationDevice(earpiece)
  }

  private fun restoreMode() {
    val previous = savedMode ?: return
    savedMode = null
    if (Build.VERSION.SDK_INT >= 31) audioManager.clearCommunicationDevice()
    audioManager.mode = previous
  }

  private val focusListener =
    AudioManager.OnAudioFocusChangeListener { change ->
      when (change) {
        AudioManager.AUDIOFOCUS_LOSS -> onInterruption?.invoke(true, false)
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> onInterruption?.invoke(true, true)
        AudioManager.AUDIOFOCUS_GAIN -> onInterruption?.invoke(false, true)
      }
    }
  private var holdsFocus = false

  // True when this playback holds audio focus (already held counts), false when the system refused it.
  private fun requestFocus(): Boolean {
    if (holdsFocus) return true
    val result =
      if (Build.VERSION.SDK_INT >= 26) {
        val request =
          AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(speechAttributes)
            .setOnAudioFocusChangeListener(focusListener, main)
            .build()
        focusRequest = request
        audioManager.requestAudioFocus(request)
      } else {
        @Suppress("DEPRECATION")
        audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
      }
    holdsFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    if (!holdsFocus) focusRequest = null
    return holdsFocus
  }

  private fun abandonFocus() {
    if (!holdsFocus) return
    holdsFocus = false
    if (Build.VERSION.SDK_INT >= 26) {
      focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
    } else {
      @Suppress("DEPRECATION")
      audioManager.abandonAudioFocus(focusListener)
    }
    focusRequest = null
  }

  private companion object {
    const val DRAIN_POLL_MS = 20L
  }
}
