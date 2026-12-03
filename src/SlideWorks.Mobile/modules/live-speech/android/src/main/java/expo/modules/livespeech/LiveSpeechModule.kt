package expo.modules.livespeech

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// C8's JS contract and nothing else: every function hands over to ListenPlayback, VoiceCatalog or AudioRoutes.
class LiveSpeechModule : Module() {
  private val routes = AudioRoutes()
  private val catalog: VoiceCatalog = NoopVoiceCatalog()
  private val playback by lazy {
    ListenPlayback(routes, catalog) { event, payload -> sendEvent(event, payload) }
  }

  private fun choiceOf(map: Map<String, Any?>): PlaysOnChoice =
    when (map["kind"]) {
      "loudspeaker" -> PlaysOnChoice.Loudspeaker
      "earpiece" -> PlaysOnChoice.Earpiece
      "headphones" -> PlaysOnChoice.Headphones(map["id"] as? String ?: "", map["name"] as? String ?: "")
      else -> PlaysOnChoice.Automatic
    }

  override fun definition() = ModuleDefinition {
    Name("LiveSpeech")

    Events(
      "utteranceStart",
      "utteranceDone",
      "utteranceError",
      "remoteCommand",
      "headphonesOut",
      "outputsChanged",
      "interruption",
      "sessionEnded",
      "voicesChanged",
    )

    AsyncFunction("startSession") { meta: Map<String, Any?> ->
      playback.startSession(meta["title"] as? String ?: "", meta["artist"] as? String ?: "")
    }

    Function("updateNowPlaying") { meta: Map<String, Any?> ->
      playback.updateNowPlaying(meta["title"] as? String, meta["artist"] as? String)
    }

    Function("enqueue") { line: Map<String, Any?>, replaceQueued: Boolean ->
      playback.enqueue(
        line["id"] as? String ?: "",
        line["text"] as? String ?: "",
        line["locale"] as? String ?: "",
        line["voiceId"] as? String,
        (line["rate"] as? Number)?.toDouble() ?: 1.0,
        replaceQueued,
      )
    }

    Function("jumpToLive") { playback.jumpToLive() }

    Function("pause") { playback.pause() }

    Function("resume") { playback.resume() }

    AsyncFunction("endSession") { playback.endSession() }

    AsyncFunction("getVoices") { promise: Promise ->
      catalog.voices { voices -> promise.resolve(voices.map { it.toMap() }) }
    }

    AsyncFunction("previewVoice") { voiceId: String, locale: String, text: String ->
      playback.previewVoice(voiceId, locale, text)
    }

    AsyncFunction("openVoiceInstaller") { catalog.installer() }

    // TODO: list the connected outputs from AudioRoutes.
    AsyncFunction("getOutputs") { emptyList<Map<String, Any>>() }

    AsyncFunction("setPlaysOn") { choice: Map<String, Any?> ->
      when (playback.setPlaysOn(choiceOf(choice))) {
        PlaysOnResult.Ok -> "ok"
        PlaysOnResult.Unavailable -> "unavailable"
      }
    }

    // Android needs no permission for the earpiece.
    AsyncFunction("earpiecePermission") { "granted" }

    AsyncFunction("requestEarpiecePermission") { "granted" }

    Function("showRoutePicker") { }
  }
}
