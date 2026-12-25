package expo.modules.livespeech

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// C8's JS contract and nothing else: every function hands over to ListenPlayback, VoiceCatalog or AudioRoutes.
class LiveSpeechModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext) { "React context is gone" }
  private val routesLazy = lazy { AudioRoutes(context) }
  private val routes by routesLazy
  private val catalogLazy = lazy { EngineVoiceCatalog(context) }
  private val catalog by catalogLazy
  private val playbackLazy = lazy {
    ListenPlayback(routes, catalog, { event, payload -> sendEvent(event, payload) }, { appContext.reactContext })
  }

  private val playback by playbackLazy

  // Every playback call hops to the main looper, in order (Media3 and the sink's routing need it).
  private val entry by lazy {
    val main = Handler(Looper.getMainLooper())
    ListenEntryPoints(playback) { task -> main.post(task) }
  }

  private fun <T> Promise.resolveWith(result: Result<T>, value: (T) -> Any?) =
    result.fold(
      { resolve(value(it)) },
      { e ->
        if (e is ListenSessionException) reject(CodedException(e.code, e.code, e))
        else reject(CodedException(e.message ?: "error", e))
      },
    )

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
      routes.sessionActive = { playback.active }
      routes.onHeadphonesOut = { output, left ->
        playback.headphonesOut(output, left)
      }
      routes.onOutputsChanged = { outputs -> sendEvent("outputsChanged", mapOf("outputs" to outputs.map { it.toMap() })) }
      routes.onInterruption = { began, shouldResume ->
        sendEvent("interruption", mapOf("type" to if (began) "began" else "ended", "shouldResume" to shouldResume))
      }
      routes.watch()
      catalog.onVoicesChanged = { sendEvent("voicesChanged", emptyMap<String, Any>()) }
    }

    OnDestroy {
      val main = Handler(Looper.getMainLooper())
      main.post {
        if (playbackLazy.isInitialized()) playback.destroy()
        if (routesLazy.isInitialized()) routes.stop()
        if (catalogLazy.isInitialized()) catalog.shutdown()
      }
    }

    OnActivityEntersForeground { catalog.refreshIfChanged() }

    AsyncFunction("startSession") { meta: Map<String, Any?>, promise: Promise ->
      entry.call({ startSession(meta["title"] as? String ?: "", meta["artist"] as? String ?: "") }) {
        promise.resolveWith(it) { null }
      }
    }

    Function("updateNowPlaying") { meta: Map<String, Any?> ->
      entry.fire { updateNowPlaying(meta["title"] as? String, meta["artist"] as? String) }
    }

    Function("enqueue") { line: Map<String, Any?>, replaceQueued: Boolean ->
      entry.fire {
        enqueue(
          line["id"] as? String ?: "",
          line["text"] as? String ?: "",
          line["locale"] as? String ?: "",
          line["voiceId"] as? String,
          (line["rate"] as? Number)?.toDouble() ?: 1.0,
          replaceQueued,
        )
      }
    }

    Function("jumpToLive") { entry.fire { jumpToLive() } }

    Function("pause") { entry.fire { pause() } }

    Function("resume") { entry.fire { resume() } }

    AsyncFunction("endSession") { promise: Promise -> entry.call({ endSession() }) { promise.resolveWith(it) { null } } }

    AsyncFunction("getVoices") { promise: Promise ->
      catalog.voices { voices -> promise.resolve(voices.map { it.toMap() }) }
    }

    AsyncFunction("previewVoice") { voiceId: String, locale: String, text: String, promise: Promise ->
      entry.call({ previewVoice(voiceId, locale, text) }) { promise.resolveWith(it) { null } }
    }

    AsyncFunction("openVoiceInstaller") { catalog.installer() }

    AsyncFunction("getOutputs") { outputMaps(routes) }

    AsyncFunction("setPlaysOn") { choice: Map<String, Any?>, promise: Promise ->
      entry.call({ setPlaysOn(choiceOf(choice)) }) {
        promise.resolveWith(it) { result -> if (result == PlaysOnResult.Ok) "ok" else "unavailable" }
      }
    }

    // Android needs no permission for the earpiece.
    AsyncFunction("earpiecePermission") { "granted" }

    AsyncFunction("requestEarpiecePermission") { "granted" }

    Function("showRoutePicker") { }
  }
}
