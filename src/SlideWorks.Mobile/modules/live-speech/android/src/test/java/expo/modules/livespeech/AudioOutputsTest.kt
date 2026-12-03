package expo.modules.livespeech

import org.junit.Assert.assertEquals
import org.junit.Test

class AudioOutputsTest {
  @Test
  fun OutputMaps_WhenTheSeamListsOutputs_ShouldReturnThemWithTheContractKeys() {
    val seam = FakeAudioOutputs(listOf(AudioOutputDto("bt-1", "headphones", "Buds")))

    assertEquals(listOf(mapOf("id" to "bt-1", "kind" to "headphones", "name" to "Buds")), outputMaps(seam))
  }

  @Test
  fun OutputMaps_WhenTheSeamListsNothing_ShouldReturnEmpty() {
    assertEquals(emptyList<Map<String, Any>>(), outputMaps(FakeAudioOutputs()))
  }

  @Test
  fun AudioRoutes_WhenStubbed_ShouldListNoOutputs() {
    assertEquals(emptyList<AudioOutputDto>(), AudioRoutes().outputs())
  }
}
