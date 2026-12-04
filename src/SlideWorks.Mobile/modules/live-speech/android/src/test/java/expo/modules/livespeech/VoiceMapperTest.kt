package expo.modules.livespeech

import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceMapperTest {
  @Test
  fun Quality_WhenAndroidQualityIsHighOrVeryHigh_ShouldBeEnhancedOrPremium() {
    assertEquals("default", VoiceMapper.quality(300))
    assertEquals("enhanced", VoiceMapper.quality(400))
    assertEquals("premium", VoiceMapper.quality(500))
  }

  @Test
  fun Map_WhenVoiceIsNotInstalledAndNeedsNetwork_ShouldCarryBothFlags() {
    val voices = VoiceMapper.map(listOf(RawVoice("th-th-x-tha-network", "th-TH", 400, true, true)))

    assertEquals(
      listOf(NativeVoiceDto("th-th-x-tha-network", "th-th-x-tha-network", "th-TH", "enhanced", true, true)),
      voices,
    )
  }

  @Test
  fun Map_WhenVoicesArriveInAnyOrder_ShouldSortByLocaleThenBestQualityThenName() {
    val voices =
      VoiceMapper.map(
        listOf(
          RawVoice("b", "th-TH", 300, false, false),
          RawVoice("a", "en-US", 300, false, false),
          RawVoice("c", "th-TH", 500, false, false),
        )
      )

    assertEquals(listOf("a", "c", "b"), voices.map { it.id })
  }
}
