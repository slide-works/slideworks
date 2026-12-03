package expo.modules.livespeech

import java.io.File

sealed class RenderResult {
  data class Rendered(val file: File) : RenderResult()

  data class Failed(val code: String) : RenderResult()
}
