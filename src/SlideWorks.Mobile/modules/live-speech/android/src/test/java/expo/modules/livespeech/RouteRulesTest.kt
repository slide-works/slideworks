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
          RawDevice(7, DeviceKinds.BLUETOOTH_SCO, "Buds"),
          RawDevice(8, DeviceKinds.BLUETOOTH_A2DP, "Buds"),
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
}
