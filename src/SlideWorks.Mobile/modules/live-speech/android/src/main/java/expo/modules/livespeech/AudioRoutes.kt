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
  private var framesWritten = 0L
  private var savedMode: Int? = null
  private var focusRequest: AudioFocusRequest? = null
  private var tracker: OutputTracker? = null
  private var watching = false

  // Set by LiveSpeechModule. Both run on the main thread.
  var onHeadphonesOut: ((output: String, outputsLeft: List<AudioOutputDto>) -> Unit)? = null
  var onOutputsChanged: ((outputs: List<AudioOutputDto>) -> Unit)? = null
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

  private fun raw(): List<RawDevice> = devices().map { RawDevice(it.id, it.type, it.productName.toString()) }

  override fun outputs(): List<AudioOutputDto> = OutputList.from(raw())

  // Starts listening for pull-outs, once. Called by the module when it is created.
  fun watch() {
    if (watching) return
    watching = true
    tracker = OutputTracker(outputs(), { choice }, { name, left -> onHeadphonesOut?.invoke(name, left) }, { o ->
      onOutputsChanged?.invoke(o)
    })
    audioManager.registerAudioDeviceCallback(
      object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
          tracker?.onDevicesChanged(outputs())
        }

        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
          tracker?.onDevicesChanged(outputs())
        }
      },
      main,
    )
    context.registerReceiver(
      object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
          tracker?.onBecomingNoisy(outputs())
        }
      },
      IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
    )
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
    applyMode()
    applyDevice(built)
    requestFocus()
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
    framesWritten += done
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
    this.choice = choice
    val t = synchronized(trackLock) { track }
    if (t != null) {
      applyMode()
      applyDevice(t)
    }
    return PlaysOnResult.Ok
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

  private fun applyDevice(t: AudioTrack) {
    val wanted = resolve(choice, raw())?.id
    t.preferredDevice = wanted?.let { id -> devices().firstOrNull { it.id == id } }
  }

  // Earpiece plays through the communication path: MODE_IN_COMMUNICATION and the earpiece as communication device.
  // Every other choice leaves it. The previous mode is put back by restoreMode().
  private fun applyMode() {
    if (choice is PlaysOnChoice.Earpiece) {
      if (savedMode == null) savedMode = audioManager.mode
      audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
      // Before API 31 the communication mode alone sends sound to the earpiece.
      if (Build.VERSION.SDK_INT >= 31) {
        devices().firstOrNull { it.type == DeviceKinds.BUILTIN_EARPIECE }?.let { audioManager.setCommunicationDevice(it) }
      }
    } else {
      restoreMode()
    }
  }

  private fun restoreMode() {
    val previous = savedMode ?: return
    savedMode = null
    if (Build.VERSION.SDK_INT >= 31) audioManager.clearCommunicationDevice()
    audioManager.mode = previous
  }

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT < 26 || focusRequest != null) return
    val request =
      AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(speechAttributes)
        .setOnAudioFocusChangeListener(
          { change ->
            when (change) {
              AudioManager.AUDIOFOCUS_LOSS -> onInterruption?.invoke(true, false)
              AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> onInterruption?.invoke(true, true)
              AudioManager.AUDIOFOCUS_GAIN -> onInterruption?.invoke(false, true)
            }
          },
          main,
        )
        .build()
    focusRequest = request
    audioManager.requestAudioFocus(request)
  }

  private fun abandonFocus() {
    if (Build.VERSION.SDK_INT < 26) return
    focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
    focusRequest = null
  }

  private companion object {
    const val DRAIN_POLL_MS = 20L
  }
}
