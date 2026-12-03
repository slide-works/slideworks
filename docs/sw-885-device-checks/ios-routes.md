# iOS audio routes and voices device checks (SW-885, T16)

`AudioRoutes.swift`, `SystemVoiceCatalog.swift` and the wiring in `LiveSpeechModule.swift` have never been compiled or
run: no agent has a Mac or an iPhone. The first compile is T17's EAS development build. Record each result below with
the build number and iOS version.

## How it works

- `AudioRoutes` is the only code that touches `AVAudioSession`. Policy (C8):
  - Automatic, a named headphone, and Loudspeaker with no headphones in: `.playback`, mode `.spokenAudio`, no options
    (not mixable), override `.none`.
  - Loudspeaker while headphones are in: `.playAndRecord`, mode `.spokenAudio`, `overrideOutputAudioPort(.speaker)`.
  - Earpiece: `.playAndRecord`, no `defaultToSpeaker`, override `.none`.
  - Both `.playAndRecord` cases answer `needsPermission` and leave the session untouched until record permission is
    granted (undetermined and denied both answer it).
  - Leaving them goes through `applyPlayback`: override `.none` first, then `.playback`. `deactivate` uses
    `.notifyOthersOnDeactivation`.
- `setPlaysOn({headphones, id})` is `ok` only when `id` is a port uid in the current route, else `unavailable`.
  Before `startSession` it answers `unavailable` (D48, in `ListenPlayback`); the microphone check runs on the
  `setPlaysOn` that T10 sends after `startSession`.
- Route change with reason `oldDeviceUnavailable` and headphones in the previous route: `headphonesOut`
  (`output` = that port's name, `outputsLeft` = current route plus Loudspeaker and, on iPhone, Earpiece). Every other
  change: `outputsChanged`. `ListenPlayback` pauses on `headphonesOut` unless Loudspeaker or Earpiece is chosen (D46).
- The speaker override hides headphones from `currentRoute`, so `AudioRoutes` remembers them while it is in force.
  If they are pulled out during Loudspeaker, it drops back to `.playback` before emitting.
- `LiveSpeechModule` owns one `AudioRoutes`, created in `OnCreate`, and is its only `onRouteChange` receiver (so one
  observer, no duplicate events). With a session running it hands the change to `ListenPlayback` (D46 pause, then
  `headphonesOut` / `outputsChanged`). With no session it emits `outputsChanged` only (a `headphonesOut` becomes
  `outputsChanged` with the outputs left) and never activates the audio session.
- Interruptions: began -> `onInterruption(true, false)`; ended -> `onInterruption(false, shouldResume)`.
- `earpiecePermission` / `requestEarpiecePermission` use `AVAudioApplication` on iOS 17+, `AVAudioSession` before.
- `showRoutePicker` attaches a hidden `AVRoutePickerView` to the key window and taps its button.
- Voices: `AVSpeechSynthesisVoice.speechVoices()`, `id` = identifier, `locale` = `language`, quality `premium` /
  `enhanced` / `default`, sorted by locale, quality, name. `voicesChanged` fires on
  `availableVoicesDidChangeNotification` (iOS 17+) and, on every version, `willEnterForegroundNotification`; both only
  emit when the sorted identifiers differ from the last list. `previewVoice` speaks only the exact identifier: if it is
  gone it speaks nothing, refreshes the list and emits `voicesChanged`. `openVoiceInstaller` opens the app's Settings page, returns false.

## Journeys

- IOS-R1: Earpiece with permission undetermined: the explainer, then the OS prompt; granted: sound only from the
  earpiece. IOS-R2: denied: the denied text and Open Settings; Loudspeaker still works.
- IOS-R3: Loudspeaker with AirPods in, permission granted: sound from the loudspeaker, no orange microphone dot.
  Denied: the denied text, sound stays in the AirPods.
- IOS-R8: from IOS-R3 choose Automatic: sound back in the AirPods. End listening: Apple Music resumes.
- IOS-R4: Automatic, AirPods out: stops within 0.5 s, toast offers Loudspeaker and Earpiece. With Loudspeaker chosen
  it keeps playing (and the session returns to `.playback`).
- IOS-R5: Other device...: the system picker; choosing a Bluetooth speaker moves sound there.
- IOS-R6 (V2): zh-Hant with Cantonese then Mandarin by identifier, Spoken Content set to each: the dialect follows the
  voice, or record that the OS overrides it.
- IOS-R7 (V3): download an Enhanced voice in Settings and return: listed as `enhanced`, the sheet refreshes. Check on
  iOS 16.4 too (foreground refresh) and on iOS 17+. Delete a voice in Settings, return without refreshing, tap its
  preview: nothing is spoken and the list drops it.
- IOS-R9: with the Listen sheet open and no session, connect AirPods: the Plays on chips gain them; disconnect: they go.
  No `headphonesOut` toast before a session.

## Could not be verified without a compiler or a device

- All Swift signatures were written from memory of the iOS 16/17 SDK: `AVAudioApplication.shared.recordPermission`,
  `AVAudioApplication.requestRecordPermission(completionHandler:)` (iOS 17 SDK, so Xcode 15 or later is needed even
  though the code is guarded by `#available`), `AVAudioSession.requestRecordPermission`,
  `AVSpeechSynthesizer.availableVoicesDidChangeNotification`, `AVAudioSession.PortOverride`, the port-type constants.
- Whether `.playAndRecord` with no options sends sound to the earpiece when AirPods are connected (expected: yes,
  Bluetooth input is not allowed so the route falls to the receiver).
- Whether the orange microphone dot stays off in `.playAndRecord` + speaker override when no input node runs.
- Whether `oldDeviceUnavailable` during the speaker override carries the headphones in its previous route (the code
  falls back to the remembered headphones if it does not).
- Whether tapping the hidden `AVRoutePickerView`'s button shows the picker (it finds the first `UIButton` subview).
- Whether changing the category mid-session (leaving Loudspeaker on headphones-out) makes the engine restart and
  `ListenPlayback.recoverEngine` take it back cleanly.
- While the override is in force `getOutputs()` (the current route) does not list the headphones, so the sheet loses
  their chip until the override ends. The contract says the current route; revisit if the device check finds it odd.
- Voice preview outside a session uses the default session category, so the silent switch may mute it.
- Notification handlers run through `DispatchQueue.main.async` + `MainActor.assumeIsolated`, as 0d1 does; Swift 6
  strict concurrency may warn about the non-Sendable notification values captured.
