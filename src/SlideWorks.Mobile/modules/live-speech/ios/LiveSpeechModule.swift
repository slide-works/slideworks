import ExpoModulesCore

// C8's JS contract and nothing else: every function hands over to ListenPlayback, VoiceCatalog or AudioRoutes.
public final class LiveSpeechModule: Module {
  private let catalog: VoiceCatalog = NoopVoiceCatalog()
  private var routes: AudioRoutes?
  private var playback: ListenPlayback?

  @MainActor
  private func session() -> ListenPlayback {
    if let playback { return playback }
    let routes = AudioRoutes()
    let made = ListenPlayback(policy: routes, catalog: catalog) { [weak self] event, payload in
      self?.sendEvent(event, payload)
    }
    self.routes = routes
    playback = made
    return made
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

    Events(
      "utteranceStart", "utteranceDone", "utteranceError", "remoteCommand", "headphonesOut",
      "outputsChanged", "interruption", "sessionEnded", "voicesChanged")

    AsyncFunction("startSession") { (meta: [String: Any]) in
      await MainActor.run {
        self.session().startSession(
          title: meta["title"] as? String ?? "", artist: meta["artist"] as? String ?? "")
      }
    }

    // The synchronous functions return at once and run on the main actor, in call order.
    Function("updateNowPlaying") { (meta: [String: Any]) in
      Task { @MainActor in
        self.session().updateNowPlaying(title: meta["title"] as? String, artist: meta["artist"] as? String)
      }
    }

    Function("enqueue") { (line: [String: Any], replaceQueued: Bool) in
      Task { @MainActor in
        self.session().enqueue(
          id: line["id"] as? String ?? "", text: line["text"] as? String ?? "",
          locale: line["locale"] as? String ?? "", voiceId: line["voiceId"] as? String,
          rate: (line["rate"] as? Double) ?? 1.0, replaceQueued: replaceQueued)
      }
    }

    Function("jumpToLive") { Task { @MainActor in self.session().jumpToLive() } }

    Function("pause") { Task { @MainActor in self.session().pause() } }

    Function("resume") { Task { @MainActor in self.session().resume() } }

    AsyncFunction("endSession") { await MainActor.run { self.session().endSession() } }

    AsyncFunction("getVoices") { () -> [[String: Any]] in
      self.catalog.voices().map { $0.asDictionary }
    }

    AsyncFunction("previewVoice") { (voiceId: String, locale: String, text: String) in
      self.catalog.preview(id: voiceId, locale: locale, text: text)
    }

    // iOS cannot install voices: the real implementation opens the app's Settings page and returns false.
    AsyncFunction("openVoiceInstaller") { () -> Bool in false }

    AsyncFunction("getOutputs") { () -> [[String: Any]] in
      await MainActor.run { self.session().outputs().map { $0.asDictionary } }
    }

    AsyncFunction("setPlaysOn") { (choice: [String: Any]) -> String in
      let result = await MainActor.run { self.session().setPlaysOn(self.choice(from: choice)) }
      switch result {
      case .ok: return "ok"
      case .unavailable: return "unavailable"
      case .needsPermission: return "needsPermission"
      case .failed: return "unavailable"
      }
    }

    // TODO: report the microphone permission state (AVAudioApplication.recordPermission).
    AsyncFunction("earpiecePermission") { () -> String in "undetermined" }

    // TODO: show the microphone prompt.
    AsyncFunction("requestEarpiecePermission") { () -> String in "denied" }

    Function("showRoutePicker") {}
  }
}
