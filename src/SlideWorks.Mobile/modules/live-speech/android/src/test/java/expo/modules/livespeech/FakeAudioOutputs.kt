package expo.modules.livespeech

class FakeAudioOutputs(var listed: List<AudioOutputDto> = emptyList()) : AudioOutputs {
  override fun outputs(): List<AudioOutputDto> = listed
}
