package expo.modules.livespeech

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RouteRulesTest {
  private val wired = AudioOutputDto("11", "headphones", "Wired headset")
  private val buds = AudioOutputDto("12", "headphones", "Buds")
  private val speaker = AudioOutputDto("2", "loudspeaker", "Loudspeaker")

  @Test
  fun DeviceKinds_WhenBleHeadset_ShouldBeHeadphones() {
    assertEquals("headphones", DeviceKinds.classify(DeviceKinds.BLE_HEADSET))
  }

  @Test
  fun DeviceKinds_WhenBleSpeaker_ShouldNotBeHeadphones() {
    assertNull(DeviceKinds.classify(DeviceKinds.BLE_SPEAKER))
  }

  @Test
  fun DeviceKinds_WhenBuiltInDevices_ShouldBeLoudspeakerAndEarpiece() {
    assertEquals("loudspeaker", DeviceKinds.classify(DeviceKinds.BUILTIN_SPEAKER))
    assertEquals("earpiece", DeviceKinds.classify(DeviceKinds.BUILTIN_EARPIECE))
  }

  @Test
  fun OutputList_WhenHeadsetIsBothA2dpAndSco_ShouldListItOnceAsA2dp() {
    val outputs =
      OutputList.from(
        listOf(
          RawDevice(7, DeviceKinds.BLUETOOTH_SCO, "Buds", "AA:01"),
          RawDevice(8, DeviceKinds.BLUETOOTH_A2DP, "Buds", "AA:01"),
          RawDevice(2, DeviceKinds.BUILTIN_SPEAKER, "Pixel"),
          RawDevice(1, DeviceKinds.BUILTIN_EARPIECE, "Pixel"),
          RawDevice(30, DeviceKinds.BLE_SPEAKER, "Party box"),
        )
      )

    assertEquals(
      listOf(
        AudioOutputDto("8", "headphones", "Buds"),
        AudioOutputDto("2", "loudspeaker", "Loudspeaker"),
        AudioOutputDto("1", "earpiece", "Earpiece"),
      ),
      outputs,
    )
  }

  @Test
  fun NoisyRule_WhenLoudspeakerChosen_ShouldNotPause() {
    assertFalse(NoisyRule.shouldPause(PlaysOnChoice.Loudspeaker, listOf(wired)))
    assertFalse(NoisyRule.shouldPause(PlaysOnChoice.Earpiece, listOf(wired)))
  }

  @Test
  fun NoisyRule_WhenAutomaticAndHeadsetRemoved_ShouldPause() {
    assertTrue(NoisyRule.shouldPause(PlaysOnChoice.Automatic, listOf(wired)))
  }

  @Test
  fun NoisyRule_WhenAutomaticAndOnlyTheSpeakerLeft_ShouldNotPause() {
    assertFalse(NoisyRule.shouldPause(PlaysOnChoice.Automatic, listOf(speaker)))
  }

  @Test
  fun NoisyRule_WhenNamedHeadphoneChosen_ShouldPauseOnlyForThatOne() {
    val chosen = PlaysOnChoice.Headphones("12", "Buds")

    assertFalse(NoisyRule.shouldPause(chosen, listOf(wired)))
    assertTrue(NoisyRule.shouldPause(chosen, listOf(buds)))
  }

  private class Seen {
    val out = mutableListOf<Pair<String, List<AudioOutputDto>>>()
    val changed = mutableListOf<List<AudioOutputDto>>()
  }

  private fun tracker(seen: Seen, choice: PlaysOnChoice, start: List<AudioOutputDto>) =
    OutputTracker(start, { choice }, { n, l -> seen.out.add(n to l) }, { seen.changed.add(it) })

  @Test
  fun OutputTracker_WhenNoisyThenDeviceCallbackAnnounceTheSameRemoval_ShouldEmitOnce() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Automatic, listOf(wired, speaker))

    t.onBecomingNoisy(listOf(wired, speaker))
    t.onDevicesChanged(listOf(speaker))

    assertEquals(listOf("Wired headset" to listOf(speaker)), seen.out)
    assertEquals(listOf(listOf(speaker)), seen.changed)
  }

  @Test
  fun OutputTracker_WhenDeviceCallbackThenNoisy_ShouldEmitOnce() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Automatic, listOf(wired, speaker))

    t.onDevicesChanged(listOf(speaker))
    t.onBecomingNoisy(listOf(speaker))

    assertEquals(1, seen.out.size)
    assertEquals(1, seen.changed.size)
  }

  @Test
  fun OutputTracker_WhenLoudspeakerChosenAndHeadsetRemoved_ShouldOnlyReportOutputsChanged() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Loudspeaker, listOf(wired, speaker))

    t.onDevicesChanged(listOf(speaker))

    assertTrue(seen.out.isEmpty())
    assertEquals(listOf(listOf(speaker)), seen.changed)
  }

  @Test
  fun OutputTracker_WhenAHeadsetIsPluggedIn_ShouldReportOutputsChangedOnly() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Automatic, listOf(speaker))

    t.onDevicesChanged(listOf(wired, speaker))

    assertTrue(seen.out.isEmpty())
    assertEquals(listOf(listOf(wired, speaker)), seen.changed)
  }

  @Test
  fun OutputList_WhenTwoHeadphonesShareAName_ShouldListBoth() {
    val outputs =
      OutputList.from(
        listOf(
          RawDevice(21, DeviceKinds.WIRED_HEADPHONES, "Headphones"),
          RawDevice(22, DeviceKinds.USB_HEADSET, "Headphones"),
          RawDevice(31, DeviceKinds.BLUETOOTH_A2DP, "Headphones", "AA:01"),
          RawDevice(32, DeviceKinds.BLUETOOTH_A2DP, "Headphones", "AA:02"),
        )
      )

    assertEquals(listOf("21", "22", "31", "32"), outputs.map { it.id })
  }

  @Test
  fun OutputList_WhenTwinsShareAnAddressButNotAName_ShouldMergeThem() {
    val outputs =
      OutputList.from(
        listOf(
          RawDevice(7, DeviceKinds.BLUETOOTH_SCO, "Buds (calls)", "AA:01"),
          RawDevice(8, DeviceKinds.BLUETOOTH_A2DP, "Buds", "AA:01"),
        )
      )

    assertEquals(listOf(AudioOutputDto("8", "headphones", "Buds")), outputs)
  }

  @Test
  fun OutputTracker_WhenNoisyArrivesBeforeTheListUpdates_ShouldNotPauseTheStillConnectedChoice() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Headphones("12", "Buds"), listOf(wired, buds, speaker))

    t.onBecomingNoisy(listOf(wired, buds, speaker))
    assertTrue(seen.out.isEmpty())
    assertTrue(seen.changed.isEmpty())

    t.onDevicesChanged(listOf(buds, speaker))
    assertTrue(seen.out.isEmpty())
    assertEquals(listOf(listOf(buds, speaker)), seen.changed)
  }

  @Test
  fun OutputTracker_WhenAutomaticAndNoisyBeforeTheList_ShouldPauseOnceWhenTheRemovalIsKnown() {
    val seen = Seen()
    val t = tracker(seen, PlaysOnChoice.Automatic, listOf(wired, buds, speaker))

    t.onBecomingNoisy(listOf(wired, buds, speaker))
    t.onDevicesChanged(listOf(buds, speaker))

    assertEquals(listOf("Wired headset" to listOf(buds, speaker)), seen.out)
    assertEquals(1, seen.changed.size)
  }

  @Test
  fun OutputTracker_WhenOutsideASession_ShouldEmitOutputsChangedOnceAndNoHeadphonesOut() {
    val seen = Seen()
    val t = OutputTracker(listOf(wired, speaker), { PlaysOnChoice.Automatic }, { n, l -> seen.out.add(n to l) }, { seen.changed.add(it) }, { false })

    t.onDevicesChanged(listOf(speaker))

    assertTrue(seen.out.isEmpty())
    assertEquals(listOf(listOf(speaker)), seen.changed)
  }

  @Test
  fun PlaysOnRules_WhenNoSession_ShouldAnswerUnavailableWithoutApplying() {
    var applied = 0

    val result = PlaysOnRules.gate(false) { applied++; PlaysOnResult.Ok }

    assertEquals(PlaysOnResult.Unavailable, result)
    assertEquals(0, applied)
  }

  @Test
  fun PlaysOnRules_WhenInSession_ShouldApply() {
    assertEquals(PlaysOnResult.Ok, PlaysOnRules.gate(true) { PlaysOnResult.Ok })
  }

  @Test
  fun RouteSwitch_WhenAndroidRefusesTheNewRoute_ShouldRestoreThePreviousAndBeUnavailable() {
    val applied = mutableListOf<PlaysOnChoice>()
    val previous = PlaysOnChoice.Loudspeaker
    val next = PlaysOnChoice.Headphones("12", "Buds")

    val result = RouteSwitch.switchTo(previous, next) { applied.add(it); it != next }

    assertEquals(PlaysOnResult.Unavailable, result)
    assertEquals(listOf<PlaysOnChoice>(next, previous), applied)
  }

  @Test
  fun RouteSwitch_WhenAndroidAcceptsTheNewRoute_ShouldBeOkAndKeepIt() {
    val applied = mutableListOf<PlaysOnChoice>()

    val result = RouteSwitch.switchTo(PlaysOnChoice.Automatic, PlaysOnChoice.Earpiece) { applied.add(it); true }

    assertEquals(PlaysOnResult.Ok, result)
    assertEquals(listOf<PlaysOnChoice>(PlaysOnChoice.Earpiece), applied)
  }

  private fun voice(needsDownload: Boolean) = NativeVoiceDto("th-1", "Thai", "th-TH", "default", needsDownload, false)

  @Test
  fun VoiceChange_WhenOnlyNeedsDownloadFlips_ShouldCountAsChanged() {
    assertTrue(VoiceChange.changed(listOf(voice(true)), listOf(voice(false))))
  }

  @Test
  fun VoiceChange_WhenTheListIsTheSame_ShouldNotCountAsChanged() {
    assertFalse(VoiceChange.changed(listOf(voice(true)), listOf(voice(true))))
    assertFalse(VoiceChange.changed(null, listOf(voice(true))))
  }
}
