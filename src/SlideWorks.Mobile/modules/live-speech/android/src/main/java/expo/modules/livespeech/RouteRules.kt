package expo.modules.livespeech

// The routing decisions that need no Android classes, so JVM tests cover them. AudioRoutes feeds them real devices.

// One output device as AudioDeviceInfo reports it: its id, its AudioDeviceInfo.TYPE_* value and its name.
// `address` is AudioDeviceInfo.getAddress(): the Bluetooth MAC or wired address, "" when the device has none.
data class RawDevice(val id: Int, val type: Int, val name: String, val address: String = "")

object DeviceKinds {
  // AudioDeviceInfo.TYPE_* values. The BLE ones are API 31, so they are spelled out here.
  const val BUILTIN_EARPIECE = 1
  const val BUILTIN_SPEAKER = 2
  const val WIRED_HEADSET = 3
  const val WIRED_HEADPHONES = 4
  const val BLUETOOTH_SCO = 7
  const val BLUETOOTH_A2DP = 8
  const val USB_HEADSET = 22
  const val HEARING_AID = 23
  const val BLE_HEADSET = 26
  const val BLE_SPEAKER = 27

  private val HEADPHONE_TYPES =
    setOf(WIRED_HEADSET, WIRED_HEADPHONES, BLUETOOTH_SCO, BLUETOOTH_A2DP, USB_HEADSET, HEARING_AID, BLE_HEADSET)

  // "headphones", "loudspeaker", "earpiece", or null for a device the listener cannot pick (HDMI, a BLE speaker, ...).
  // A Bluetooth or BLE speaker is not headphones: it plays to the room.
  fun classify(type: Int): String? =
    when {
      type == BUILTIN_SPEAKER -> "loudspeaker"
      type == BUILTIN_EARPIECE -> "earpiece"
      type in HEADPHONE_TYPES -> "headphones"
      else -> null
    }
}

object OutputList {
  const val LOUDSPEAKER_NAME = "Loudspeaker"
  const val EARPIECE_NAME = "Earpiece"

  // C8's getOutputs(): every connected headphone by id, then the loudspeaker and the earpiece when the phone has them.
  // A Bluetooth headset shows up as both A2DP and SCO under one address; the A2DP (media) one is the one listed. Devices
  // without an address are never merged, whatever their names: two "Headphones" stay two outputs.
  fun from(devices: List<RawDevice>): List<AudioOutputDto> {
    val headphones =
      devices
        .filter { DeviceKinds.classify(it.type) == "headphones" }
        .groupBy { if (it.address.isNotEmpty()) "a:${it.address}" else "i:${it.id}" }
        .map { (_, same) -> same.firstOrNull { it.type != DeviceKinds.BLUETOOTH_SCO } ?: same.first() }
        .map { AudioOutputDto(it.id.toString(), "headphones", it.name) }
    val speaker =
      devices.firstOrNull { it.type == DeviceKinds.BUILTIN_SPEAKER }?.let {
        AudioOutputDto(it.id.toString(), "loudspeaker", LOUDSPEAKER_NAME)
      }
    val earpiece =
      devices.firstOrNull { it.type == DeviceKinds.BUILTIN_EARPIECE }?.let {
        AudioOutputDto(it.id.toString(), "earpiece", EARPIECE_NAME)
      }
    return headphones + listOfNotNull(speaker, earpiece)
  }
}

object NoisyRule {
  // D46: pull-out pauses only for Automatic or for the named headphone that went. A chosen Loudspeaker or Earpiece keeps
  // playing. `removed` are the outputs that just left.
  fun shouldPause(choice: PlaysOnChoice, removed: List<AudioOutputDto>): Boolean {
    val headphones = removed.filter { it.kind == "headphones" }
    return when (choice) {
      is PlaysOnChoice.Automatic -> headphones.isNotEmpty()
      is PlaysOnChoice.Headphones -> headphones.any { it.id == choice.id }
      is PlaysOnChoice.Loudspeaker,
      is PlaysOnChoice.Earpiece -> false
    }
  }
}

object PlaysOnRules {
  // D48: with no session, setPlaysOn answers unavailable and changes nothing (`apply` is not called).
  fun gate(inSession: Boolean, apply: () -> PlaysOnResult): PlaysOnResult =
    if (inSession) apply() else PlaysOnResult.Unavailable
}

object RouteSwitch {
  // Applies `next` through `apply` (which reports whether Android accepted every routing call). On a refusal the
  // previous choice is applied again and the answer is Unavailable, so audio never keeps a half-switched route.
  fun switchTo(previous: PlaysOnChoice, next: PlaysOnChoice, apply: (PlaysOnChoice) -> Boolean): PlaysOnResult {
    if (apply(next)) return PlaysOnResult.Ok
    apply(previous)
    return PlaysOnResult.Unavailable
  }
}

object VoiceChange {
  // The whole entry counts (needsDownload, quality, requiresNetwork), not only the id: installing a listed voice keeps
  // its id.
  fun changed(before: List<NativeVoiceDto>?, now: List<NativeVoiceDto>): Boolean = before != null && before != now
}

// Turns the two Android signals (the becoming-noisy broadcast, the device callback) into one headphonesOut per removal
// and one outputsChanged per change. headphonesOut is for removals that NoisyRule says pause, and only while a session
// is on. All calls on the main thread.
//
// The becoming-noisy broadcast says headphones left but not which, so it never marks a device as gone by itself: only a
// device missing from the list does. When the list has not caught up yet, the device callback (which carries the
// removed devices, already taken out of `current`) reports the removal a moment later.
class OutputTracker(
  initial: List<AudioOutputDto>,
  private val choice: () -> PlaysOnChoice,
  private val onHeadphonesOut: (output: String, outputsLeft: List<AudioOutputDto>) -> Unit,
  private val onOutputsChanged: (outputs: List<AudioOutputDto>) -> Unit,
  private val inSession: () -> Boolean = { true },
) {
  private var known = initial

  // The device callback: `current` is the outputs now.
  fun onDevicesChanged(current: List<AudioOutputDto>) = change(current)

  fun onBecomingNoisy(current: List<AudioOutputDto>) = change(current)

  private fun change(current: List<AudioOutputDto>) {
    val removed = known.filter { k -> k.kind == "headphones" && current.none { it.id == k.id } }
    if (current == known) return
    known = current
    if (inSession() && NoisyRule.shouldPause(choice(), removed)) {
      onHeadphonesOut(removed.first { it.kind == "headphones" }.name, current)
    }
    onOutputsChanged(current)
  }
}
