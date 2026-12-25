package expo.modules.livespeech

import java.io.File

// Renders lines with the shared engine (synthesizeToFile, never speak(), so the audio goes through the PcmSink and its
// route). The engine comes from the VoiceCatalog on every call, so an engine that died and was re-created is picked up
// on the next line.
class TtsRenderer(catalog: VoiceCatalog, cacheDir: File) :
  LineRenderer by SynthesisRenderer({ catalog.engine()?.let(::TextToSpeechEngine) }, cacheDir)
