package expo.modules.livespeech

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// C8's JS contract and nothing else: every function hands over to ListenPlayback, VoiceCatalog or AudioRoutes.
class LiveSpeechModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext) { "React context is gone" }
  // True from startSession to endSession: with no session a pull-out is only an outputsChanged (nothing to pause).
  private var inSession = false
  private val routesLazy = lazy { AudioRoutes(context) }
  private val routes by routesLazy
  private val catalogLazy = lazy { EngineVoiceCatalog(context) }
  private val catalog by catalogLazy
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

    // Route changes reach JS from here, the one receiver. A pull-out pauses playback first (D46), then JS hears of it.
    OnCreate {
      // Only called in a session; outside one the tracker's outputsChanged is the one event.
      routes.sessionActive = { inSession }
      routes.onHeadphonesOut = { output, left ->
        playback.pause()
        sendEvent("headphonesOut", mapOf("output" to output, "outputsLeft" to left.map { it.toMap() }))
      }
      routes.onOutputsChanged = { outputs -> sendEvent("outputsChanged", mapOf("outputs" to outputs.map { it.toMap() })) }
      routes.onInterruption = { began, shouldResume ->
        sendEvent("interruption", mapOf("type" to if (began) "began" else "ended", "shouldResume" to shouldResume))
      }
      routes.watch()
      catalog.onVoicesChanged = { sendEvent("voicesChanged", emptyMap<String, Any>()) }
    }

    OnDestroy {
      if (routesLazy.isInitialized()) {
        routes.close()
        routes.stop()
      }
      if (catalogLazy.isInitialized()) catalog.shutdown()
    }

    OnActivityEntersForeground { catalog.refreshIfChanged() }

    AsyncFunction("startSession") { meta: Map<String, Any?> ->
      playback.startSession(meta["title"] as? String ?: "", meta["artist"] as? String ?: "")
      inSession = true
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

    AsyncFunction("endSession") {
      inSession = false
      playback.endSession()
    }

    AsyncFunction("getVoices") { promise: Promise ->
      catalog.voices { voices -> promise.resolve(voices.map { it.toMap() }) }
    }

    AsyncFunction("previewVoice") { voiceId: String, locale: String, text: String ->
      catalog.preview(voiceId, locale, text)
    }

    AsyncFunction("openVoiceInstaller") { catalog.installer() }

    AsyncFunction("getOutputs") { outputMaps(routes) }

    AsyncFunction("setPlaysOn") { choice: Map<String, Any?> ->
      when (PlaysOnRules.gate(inSession) { playback.setPlaysOn(choiceOf(choice)) }) {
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
