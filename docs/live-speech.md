# Live speech

Live speech turns what the speaker says into subtitles for the audience, in each guest's own language. The speaker's
phone listens. The server translates. Guests read the lines on their phones and, if the speaker turns it on, on the big
screen.

## How it works

1. **The phone listens.** The speaker signs in to the app (the microphone and the speech engine are in the app only), opens a live talk under
   **Presenting now**, and taps **Subtitles**. Speech to text runs on the phone with sherpa-onnx. No audio leaves it.
2. **The phone cuts phrases.** An energy-based voice detector in JavaScript finds where a phrase starts and ends
   (adaptive noise floor, about 500 ms of silence ends a phrase, 15 s at most). While a phrase grows, the phone decodes
   it again about every 600 ms to make partial lines.
3. **Both languages at once.** The **Listening for** chips (**EN**, **TH**) choose which models run. Only **EN** is on
   at first; **TH** is disabled until its model is on the phone, so turn it on in the setup sheet to get its model and to run both. With both on, each model decodes the finished
   phrase and the more confident line wins. Each line carries the language it was heard in. Turn a chip off to run
   one model and save battery.
4. **The phone sends lines.** Partials and finals go to the server over the deck's hub (`SendCaption`). The speaker's
   state (live, paused, off) goes with `SetCaptions`.
5. **The server translates finals.** It translates into each language that has guests reading it, using the same
   translation models as the rest of the product, and sends each line to that language's group.
6. **Guests read.** Guests read on the web audience page in a browser; the native app does not show subtitles for
   guests. Guests who read the speaker's language get partials, which change as the speaker talks. Everyone
   else gets translated finals only, so their lines never rewrite themselves. If a translation fails or times out, the
   guest sees the original text with a small "not translated" marker.
7. **The big screen** shows the heard lines only while the deck's **Captions** switch is on (off by default). The switch
   is in the laptop's live chip next to Join bar, and inside the phone's Subtitles sheet.

Subtitles go to the languages in the deck's translation list, while translations are on.

### Control

One phone holds control of a live talk. Signing in is the only way to present: the phone lists the live talks you can
present, and a tap opens speaker mode. If another phone already has control, **Take control** takes it at once, with no
prompt. The old phone stays on the talk, read-only, with "{Name} took control". Subtitles follow control: they pause on
the old phone (guests see "Subtitles paused" unless the new phone's models are ready and it restarts them). The
presenter window's CC chip and the Presenting now rows name the account that holds control, not the phone, so two
phones signed in as the same person show the same name.

### The QR code

The QR code in the presenter window's **Phone** dialog signs the app in. It does not open a talk. It appears only after
**Show code**, works once for 2 minutes, and holds no deck. Phones signed in this way are listed on the Profile page,
where you can sign them out.

### When things go wrong

- **The phone leaves the app or locks.** Subtitles stop and guests see "Subtitles paused". The speaker starts them
  again when back in the app.
- **The connection drops.** Speech to text keeps running and lines queue on the phone. On reconnect only the last
  30 seconds are sent, so guests do not get a flood of old lines. If the phone does not come back within 10 minutes,
  the server turns captions off.
- **A model is missing.** In the Subtitles sheet, the first tap on **Start subtitles** finds a model missing and moves the state to "needs setup"; the second tap opens the setup sheet. There
  **Get on Wi-Fi** downloads each model row (Wi-Fi only unless the speaker confirms mobile data). Downloads are started
  by hand, one row at a time; the phone does not fetch them by itself for the talk's language. The rows are the speech
  model for each language in **Listening for**, plus the voice model (Silero), which must be on the phone before
  subtitles start even though V1 cuts phrases with the energy detector. Once all rows are ready, **Start subtitles**
  there starts listening, and only then does the phone ask for the microphone. **Speech models** in the app settings gets models ahead of
  time.

## The manifest and swapping models

Models are listed in a server-side manifest, so a model can be swapped without an app release.

- Each entry has an `id`, a `purpose` (`stt` or `vad`), an `engine`, a `modelType`, its `languages`, its `files` (role,
  name, HTTPS URL, bytes, sha256; pinning the URL to a revision is recommended, not enforced) and a `licence`. `GET /api/speech/models` returns only the active models and
  has no `active` field; `active` appears in the seed file, the admin list and the admin table.
- The phone reads the list from `GET /api/speech/models` and downloads a model's files when the speaker taps its **Get**
  button, checking every file against its sha256.
- The `SpeechModels` table is seeded once from `src/contracts/speech-models.seed.json` when it is empty. After that the
  table is the source of truth.
- Admins manage it in the **Speech to text** tab of `/admin/translations`: add a model, make it active, or remove it
  (soft delete). Activation is one speech model per language, and one voice model overall. An active model cannot be
  removed until another is active in its place. The same operations are under `/api/admin/speech`.
- The phone runs only `nemo_transducer` models whose files are `encoder`, `decoder`, `joiner` and `tokens`. A model of
  another type is in the manifest format but fails on the phone, so swapping needs a model of that shape for now.
- The seed uses Hugging Face URLs. A self-hoster can point `url` at their own storage; the phone only needs the URL and
  the hash.
- The seed lists the English model (Parakeet) and Silero. Silero is kept in the manifest and the phone's model store,
  but V1 cuts phrases with the energy detector in JavaScript. A build whose binding has a native detector can use Silero
  with no server change. The Thai model (Typhoon ASR 115M) is added to the manifest once its files are uploaded; until
  then Thai subtitles are not available.

To try a model: add it, make it active for its language, run a talk, and read the latency table.

## Latency

The **Speech to text** tab shows a table for the last 30 days, one row per pair of speech model and translation model,
aggregated from the final-line delivery rows, with speech duration counted once per line. Times are in milliseconds.

| Column | What it measures |
|---|---|
| Lines | Distinct lines delivered |
| Speech p50 | Phone time the winning model took to decode the phrase (its `transcribeSamples` call), median |
| Translate p50, p95 | Server time to translate one line for one language |
| Send p50, p95 | Server time to put one line on the in-process audience event bus for one language. It is not SignalR or client delivery time |
| Not translated % | Deliveries that fell back to the original text |

A line delivered as heard has no translation model and no translate times. The table is how the models are compared in
real talks; there are no fixed targets.

## Privacy

- **No audio is stored.** Audio is decoded on the phone and never uploaded. The app's microphone text says so.
- **The transcript is kept only when the speaker turns on Keep the transcript.** It is off by default. A row is stored
  for each final line (partials are not stored), with language, models and timings, but its text is stored only while
  Keep the transcript is on. Nothing in the
  product shows or exports a kept transcript yet.
- **Pausing** stops subtitles at once; the speaker can pause mid-talk.

## Checking it on real phones

See [Live speech, G in the device check](device-check.md#g-live-speech).
