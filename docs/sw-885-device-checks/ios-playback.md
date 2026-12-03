# iOS playback device checks (SW-885, T15)

The Swift in `src/SlideWorks.Mobile/modules/live-speech/ios/` (`ListenPlayback.swift`, `ListenAudioEngine.swift`,
`NowPlayingController.swift`) has never been compiled or run: no agent has a Mac or an iPhone. The first compile is
T17's EAS development build, and compile errors come back as fix rounds. Record each result below with the build
number and iOS version.

## How it works

- `startSession` asks `AudioSessionPolicy` to activate (Automatic), then starts one `AVAudioEngine` with one
  `AVAudioPlayerNode`. They stay running until `endSession`, so a line never needs a foreground session start.
- `AVSpeechSynthesizer.write(_:toBufferCallback:)` buffers are converted to mono Float32 44.1 kHz and scheduled as they
  arrive. The synthesizer's empty closing buffer means "all scheduled"; a one-frame silent buffer with
  `.dataPlayedBack` then fires `utteranceDone`. Lines play one after another (the next line is rendered after the
  previous one has played, so expect a short gap).
- `jumpToLive` (JS call or next-track) stops the line, drops the queue, then emits `remoteCommand jumpToLive`.
- Now Playing: title, artist, `IsLiveStream`, and the app icon read from Info.plist's primary icon (D42).
- Interruption began: speech stops, queue dropped, event emitted. Ended with `shouldResume`: session and engine restart
  and the event is emitted; JS enqueues the newest line. Ended without it: stays paused until the user resumes.
- Headphones out pauses when the choice is Automatic or a headphone; a chosen Loudspeaker or Earpiece never pauses (D46).
- A session paused for 10 minutes ends with `sessionEnded pausedTooLong` (D47). `setPlaysOn` before `startSession`
  answers `unavailable` (D48).

## Journeys

- IOS-P1: locked 60 min, a line every 3-6 s. Pass: every line heard while locked; locked start-to-done time within 1.5x
  unlocked; no line held until unlock; no `suspended` in the console. If this fails, AC10 stays open for iOS (Risk 1).
- IOS-P2: feed paused 2, 5 and 10 min, then resumed. Pass: the next line plays.
- IOS-P3: lock screen shows the deck title, `{speaker} · {language} · LIVE` and the app icon; Pause works from the lock
  screen and from Control Center; next-track is Jump to live from both (current line stops, newest plays next). Do not
  test AirPods double-tap as a pass criterion: it follows the user's AirPods setting (Settings > Bluetooth > AirPods).
- IOS-P4: Apple Music started, a phone call, Siri: speech stops. After a call ends with `shouldResume`, listening
  resumes from the newest line. If it ends without `shouldResume`, the queue is dropped and Now Playing shows paused
  until the user taps play.

## Could not be verified without a compiler or a device

- The API names were checked against the planning spike's iOS sections (which only name them, with no signatures) and
  nothing differed. Signatures were written from memory of the iOS 16 SDK: `AVSpeechSynthesizer.write`,
  `AVAudioConverter.convert(to:error:withInputFrom:)`, `AVAudioPlayerNode.scheduleBuffer(_:completionCallbackType:)`,
  `MPRemoteCommand.addTarget(handler:)`, `MPNowPlayingInfoCenter.playbackState`, `AVAudioEngineConfigurationChange`.
- Expo's `Exception` subclasses (`ListenPlaybackError.swift`) override `code` and `reason`; check `code` is overridable
  in the Expo SDK in use.
- `MainActor.assumeIsolated` with a throwing closure in `startSession` (Swift 5.9 rethrows overload).
- That `synthesizer.write` really ends with a zero-length buffer for every voice, that it can run while the app is
  locked, and the buffer formats voices return (Int16 or Float32, 22.05 or 24 kHz).
- The app icon lookup (`CFBundleIconFiles.last` through `UIImage(named:)`) works for an asset-catalog icon; if not, the
  lock screen shows no artwork.
- The 0.8-1.5 rate maps to `AVSpeechUtterance.rate` through a made-up curve (1.0 = 0.5): check that 1.5 sounds
  about 1.5x.
- AirPods double-tap follows the user's AirPods setting; it is not a pass criterion.
