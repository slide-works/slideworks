package expo.modules.livespeech

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class FakeVoiceCatalogTest {
  private val thai = NativeVoiceDto("th-1", "Thai", "th-TH", "default", false, false)

  @Test
  fun FakeVoiceCatalog_WhenAskedForVoices_ShouldCallBackWithThem() {
    val catalog = FakeVoiceCatalog(listOf(thai))
    var got: List<NativeVoiceDto>? = null

    catalog.voices { got = it }

    assertEquals(listOf(thai), got)
  }

  @Test
  fun FakeVoiceCatalog_WithoutAnInstaller_ShouldReturnFalse() {
    assertFalse(FakeVoiceCatalog(hasInstaller = false).installer())
  }

  @Test
  fun NativeVoiceDto_WhenMapped_ShouldUseTheContractKeys() {
    assertEquals(
      setOf("id", "name", "locale", "quality", "needsDownload", "requiresNetwork"),
      thai.toMap().keys,
    )
  }
}
