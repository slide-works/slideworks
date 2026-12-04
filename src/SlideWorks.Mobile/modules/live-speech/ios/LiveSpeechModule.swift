import ExpoModulesCore
import UIKit

// C8's JS contract and nothing else: every function hands over to ListenPlayback, VoiceCatalog or AudioRoutes.
public final class LiveSpeechModule: Module {
  private let catalog: VoiceCatalog = SystemVoiceCatalog()
  private var routes: AudioRoutes?
  private var playback: ListenPlayback?

  // The routes exist before any session: permission, outputs and the route picker work without one.
  @MainActor
  private func audioRoutes() -> AudioRoutes {
    if let routes { return routes }
    let made = AudioRoutes()
    // The one route observer: it emits whether or not a session runs, and never activates the audio session.
    made.onRouteChange = { [weak self] change in self?.handleRouteChange(change) }
    routes = made
    return made
  }

  @MainActor
  private func session() -> ListenPlayback {
    if let playback { return playback }
    let routes = audioRoutes()
    let made = ListenPlayback(policy: routes, catalog: catalog) { [weak self] event, payload in
      self?.sendEvent(event, payload)
    }
    playback = made
    return made
  }

  // With a session, ListenPlayback pauses (D46) and emits. Without one nothing plays, so headphonesOut is not sent: the
  // sheet just gets the outputs that are left.
  @MainActor
  private func handleRouteChange(_ change: RouteChange) {
    if let playback, playback.isActive {
      playback.handleRouteChange(change)
      return
    }
    switch change {
    case .headphonesOut(_, let outputsLeft):
      sendEvent("outputsChanged", ["outputs": outputsLeft.map { $0.asDictionary }])
    case .outputsChanged(let outputs):
      sendEvent("outputsChanged", ["outputs": outputs.map { $0.asDictionary }])
    }
  }

  // Queues the work on the main queue (serial, so calls run in the order they were made) as the main actor.
  private func onMain(_ work: @escaping @MainActor () -> Void) {
    DispatchQueue.main.async { MainActor.assumeIsolated(work) }
  }

  private func choice(from map: [String: Any]) -> PlaysOn {
    switch map["kind"] as? String {
    case "loudspeaker": return .loudspeaker
    case "earpiece": return .earpiece
    case "headphones":
      return .headphones(id: map["id"] as? String ?? "", name: map["name"] as? String ?? "")
    default: return .automatic
    }
  }

  public func definition() -> ModuleDefinition {
    Name("LiveSpeech")

    OnCreate {
      self.catalog.onVoicesChanged = { [weak self] in self?.sendEvent("voicesChanged", [:]) }
      // Create the shared routes now so route changes are observed before any session or getOutputs call.
      self.onMain { _ = self.audioRoutes() }
    }

    Events(
      "utteranceStart", "utteranceDone", "utteranceError", "remoteCommand", "headphonesOut",
      "outputsChanged", "interruption", "sessionEnded", "voicesChanged")

    // Every call that touches the session runs on the main queue, which is serial: the synchronous functions queue
    // their work (no Task, which does not keep call order) and the promise ones use the main queue form.
    AsyncFunction("startSession") { (meta: [String: Any]) in
      do {
        try MainActor.assumeIsolated {
          try self.session().startSession(
            title: meta["title"] as? String ?? "", artist: meta["artist"] as? String ?? "")
        }
      } catch ListenPlaybackError.notForeground {
        throw NotForegroundException()
      } catch {
        throw SessionFailedException()
      }
    }.runOnQueue(.main)

    Function("updateNowPlaying") { (meta: [String: Any]) in
      self.onMain {
        self.session().updateNowPlaying(title: meta["title"] as? String, artist: meta["artist"] as? String)
      }
    }

    Function("enqueue") { (line: [String: Any], replaceQueued: Bool) in
      self.onMain {
        self.session().enqueue(
          id: line["id"] as? String ?? "", text: line["text"] as? String ?? "",
          locale: line["locale"] as? String ?? "", voiceId: line["voiceId"] as? String,
          rate: (line["rate"] as? Double) ?? 1.0, replaceQueued: replaceQueued)
      }
    }

    Function("jumpToLive") { self.onMain { self.session().jumpToLive() } }

    Function("pause") { self.onMain { self.session().pause() } }

    Function("resume") { self.onMain { self.session().resume() } }

    AsyncFunction("endSession") {
      MainActor.assumeIsolated { self.session().endSession() }
    }.runOnQueue(.main)

    AsyncFunction("getVoices") { () -> [[String: Any]] in
      self.catalog.voices().map { $0.asDictionary }
    }

    AsyncFunction("previewVoice") { (voiceId: String, locale: String, text: String) in
      self.catalog.preview(id: voiceId, locale: locale, text: text)
    }

    // iOS cannot install voices: open the app's Settings page and answer false.
    AsyncFunction("openVoiceInstaller") { () -> Bool in
      if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
      return false
    }.runOnQueue(.main)

    AsyncFunction("getOutputs") { () -> [[String: Any]] in
      MainActor.assumeIsolated { self.audioRoutes().currentOutputs().map { $0.asDictionary } }
    }.runOnQueue(.main)

    AsyncFunction("setPlaysOn") { (choice: [String: Any]) -> String in
      let result = MainActor.assumeIsolated { self.session().setPlaysOn(self.choice(from: choice)) }
      switch result {
      case .ok: return "ok"
      case .unavailable: return "unavailable"
      case .needsPermission: return "needsPermission"
      case .failed: return "unavailable"
      }
    }.runOnQueue(.main)

    AsyncFunction("earpiecePermission") { () -> String in
      MainActor.assumeIsolated { self.audioRoutes().earpiecePermission() }
    }.runOnQueue(.main)

    // Shows the microphone prompt when undetermined; answers granted or denied.
    AsyncFunction("requestEarpiecePermission") { (promise: Promise) in
      self.onMain {
        self.audioRoutes().requestEarpiecePermission { granted in promise.resolve(granted ? "granted" : "denied") }
      }
    }

    Function("showRoutePicker") { self.onMain { self.audioRoutes().showRoutePicker() } }
  }
}
