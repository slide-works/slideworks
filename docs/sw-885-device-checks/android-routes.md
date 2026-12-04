# Android audio routes and voices device checks (SW-885, T14)

`AudioRoutes.kt`, `RouteRules.kt` and `VoiceCatalog.kt` (with the wiring in `LiveSpeechModule.kt`) compile and have JVM
tests in the `mobile-native-wip` workflow, but have never run on a device: no agent may use a phone. Record each
result below with the phone model and Android version.

## How it works

- `AudioRoutes` implements `PcmSink` on one `AudioTrack` (`USAGE_MEDIA`, `CONTENT_TYPE_SPEECH`, 16-bit PCM,
  `MODE_STREAM`). It is the only code that builds a track or reads a route.
  - Automatic: no preferred device. A named headphone or Loudspeaker: `setPreferredDevice` with the device whose id the
    choice carries (Loudspeaker = the built-in speaker). Earpiece: `MODE_IN_COMMUNICATION`, the earpiece as
    communication device (API 31+) and as preferred device. Leaving Earpiece, or `close()`, puts the previous mode back.
  - `setPlaysOn` answers `Unavailable` and changes nothing when the chosen device is not connected now (a headphone id
    that left, no earpiece on a tablet). It applies to the next `open` and to the open track.
  - `flush()` pauses then flushes the track, so a blocked `write` returns, and `write` answers -1 until the next `open`.
    `drain` waits on the playback thread for the playback head to pass what was written; after a flush or `close` it
    returns without calling `onDone` (the audio was dropped, not played).
  - Audio focus: `AUDIOFOCUS_GAIN` on `open` (API 26+), given back on `close`. A loss emits `interruption began`
    (`shouldResume` true only for a transient loss), a gain emits `ended` with `shouldResume` true.
- `getOutputs()`: API 33+ `getAudioDevicesForAttributes` (sinks) plus the earpiece from `getDevices`, since the earpiece
  is not a media output; below 33 `getDevices(GET_DEVICES_OUTPUTS)`. Headphones are wired, USB, Bluetooth A2DP/SCO,
  hearing aid and BLE headset. A BLE or Bluetooth speaker is not headphones. A headset that is both A2DP and SCO is
  listed once, as A2DP. Ids are `AudioDeviceInfo.id` as text.
- Pull-out: `AudioDeviceCallback` and `ACTION_AUDIO_BECOMING_NOISY` both feed `OutputTracker`, which emits one
  `headphonesOut` per removal, and only when `NoisyRule` says pause: Automatic, or the named headphone that left. A
  chosen Loudspeaker or Earpiece gets `outputsChanged` only. Every change also emits `outputsChanged`. The module
  pauses `ListenPlayback` before it emits `headphonesOut` (D46), and with no session running (before `startSession`
  or after `endSession`) it sends `outputsChanged` only.
- Voices: `TextToSpeech.getVoices()`, `id` = voice name, `locale` = language tag, quality `premium` (>= 500) /
  `enhanced` (>= 400) / `default`, `needsDownload` = the `notInstalled` feature, `requiresNetwork` from the voice.
  Sorted by locale, best quality, name. The list is empty when the engine is not ready in 3 s. The engine is shared and
  created again when its voice list comes back null.
- `openVoiceInstaller` starts `ACTION_INSTALL_TTS_DATA` (false when nothing handles it). `voicesChanged` is emitted on
  returning to the foreground when the voice ids differ from the last list sent.
- `previewVoice` speaks through the engine's own `speak()` outside a session, on the system's current route.
- `earpiecePermission` and `requestEarpiecePermission` answer `granted`.
- The manifest declares a `<queries>` entry for `TTS_SERVICE` so the engine can be bound on Android 11+.

## Journeys

- AND-R1: Plays on a named Bluetooth headset with wired headphones also in: sound only in the headset.
- AND-R2: Earpiece: sound only from the earpiece, nothing on the loudspeaker.
- AND-R3: Automatic, unplug wired headphones mid-line: stops within 0.5 s, the toast offers Loudspeaker and Earpiece.
- AND-R4: Loudspeaker chosen, unplug: keeps playing.
- AND-R5: Thai voice missing: Get opens the installer, the list refreshes on return.
- Also: with the Listen sheet open and no session, connect and disconnect headphones: the Plays on chips follow, and no
  headphones-out toast appears.

## Could not be verified without a device

- Whether `USAGE_MEDIA` plus a preferred earpiece device really reaches the earpiece. If AND-R2 fails, the track for
  Earpiece probably needs `USAGE_VOICE_COMMUNICATION`.
- Whether `getAudioDevicesForAttributes` lists every connected headphone on the test phone, and whether a headset's
  A2DP device is the one that sounds when picked.
- Whether the becoming-noisy broadcast or the device callback arrives first (the tracker handles either order).
- Whether `preview`'s `speak()` and a running session can overlap (the sheet should not offer both at once).
