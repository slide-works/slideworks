# Android playback device checks (SW-885 T13)

Run on a real Android phone with a development build. Each journey states its exact expected result.

- **AND-P1** Start listening, lock the phone for 15 minutes with the speaker's feed running. Every line is heard.
  `adb shell dumpsys activity services expo.modules.livespeech` (or the app id) shows `ListenService` with foreground
  service type `mediaPlayback`.
- **AND-P2** Tap Jump to live in the notification. The current line stops within 0.5 s and the newest line plays next.
- **AND-P3** Pause for 11 minutes. `sessionEnded { reason: pausedTooLong }` arrives, the mini player offers Resume, and
  Resume starts a new session.
- **AND-P4** `adb shell am force-stop com.google.android.tts` in the middle of a line. The next line plays.

Notes: speech is rendered with `TextToSpeech.synthesizeToFile` and written to the `PcmSink`; `speak()` is never used.
Pause stops writing at the next buffer, so up to one AudioTrack buffer (under a second) still plays out.
