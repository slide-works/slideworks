# Live speech

Live speech turns what the speaker says into subtitles for the audience, in each guest's own language. The speaker's
phone listens. The server translates. Guests read the lines on their phones and, if the speaker turns it on, on the big
screen.

## How it works

1. **The phone listens.** The speaker signs in to the app (the microphone and the speech engine are in the app only), opens a live talk under
   **Presenting now**, and taps **Subtitles**. Speech to text runs on the phone with sherpa-onnx. No audio leaves it.
2. **The phone cuts phrases.** An energy-based voice detector in JavaScript finds where a phrase starts and ends
   (adaptive noise floor, about 300 ms of silence ends a phrase). A phrase is 4 s at most: one that runs on is cut at
   its quietest moment in its last 1.5 s, so a speaker who never pauses still gets a final every 2.5 to 4 s, and the rest
   carries on as the next phrase. While a phrase grows, the phone decodes it again about every 600 ms to make partial
   lines. Each speech model runs on 4 threads.
3. **Both languages at once.** The **Listening for** chips (**EN**, **TH**) choose which models run. Only **EN** is on
   at first; **TH** is disabled until its model is on the phone, so turn it on in the setup sheet to get its model and to run both. With both on, each model decodes the finished
   phrase and the more confident line wins. Each line carries the language it was heard in. Turn a chip off to run
   one model and save battery.
4. **The phone sends lines.** Partials and finals go to the server over the deck's hub (`SendCaption`). The speaker's
   state (live, paused, off) goes with `SetCaptions`.
5. **The server cleans, then translates finals.** When a cleanup model is configured, each final is cleaned first (see
   [Cleanup](#cleanup)). The server then translates it into each language that has guests reading it, using the same
   translation models as the rest of the product, and sends each line to that language's group.
6. **Guests read.** Guests read on the web audience page in a browser; the native app does not show subtitles for
   guests. Guests who read the speaker's language get partials, which change as the speaker talks. Everyone
   else gets the partial translated about every 1.5 s (see [Translated partials](#translated-partials)), then the
   translated final. A final is revised rarely, only when a late cleanup improves it (see
   [Revisions](#revisions)); otherwise a sent line does not change. If a translation fails or times out, the
   guest sees the original text with a small "not translated" marker.
7. **The big screen** shows lines only while the deck's **Captions** switch is on (off by default). The switch
   is in the laptop's live chip next to Join bar, and inside the phone's Subtitles sheet. It shows the last final and,
   under it, the line still being spoken (raw, as heard), which its final then replaces; with nothing being spoken it
   shows the last two finals. While the switch is on and the deck's translations are on, a language picker sits beside
   it: **As spoken** (the default) shows the finals as heard, and any language in the deck's list (its primary included)
   shows them translated into that language, so an English talk can have Thai on the big screen. The line still being
   spoken is translated too, about every 1.5 s, when the big screen shows another language (see
   [Translated partials](#translated-partials)). The server translates each final once per language: when guests read the big screen's
   language, they and the big screen share one translation. A translation that fails shows the heard text, and so does
   every line on a server with no translation models: the picker lists the deck's languages whether or not a model can
   reach them (see [Translation models](self-hosting.md#what-happens-with-no-models)). The choice
   is the deck's `captionsLanguage` chrome setting (`set_look` and `PUT /api/decks/{id}/look`); a language no longer
   in the deck's list, or translations turned off, reads as As spoken.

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

## Cleanup

Speech to text slips: "cube control" for `kubectl`, "um", false starts. Cleanup fixes the heard line on the server before
it is translated, so subtitles in every language read closer to what the speaker meant. It works on text only. Audio
never leaves the phone.

What it does to a final line:

- Fixes technical terms against the current slide's text, and keeps code and product names as they are.
- Removes fillers and false starts. A line that is only noise comes back empty and is dropped: nothing is sent for it.
- Sees more of the talk than translation does: the last 20 finals sent in this run, cut from the oldest until they total
  at most 1,500 characters. Translation still keeps the last 3.
- Then applies the text rules (for Thai: a space between Thai and Latin letters or digits, repeated `ๆ` squashed to one).
  A line empty after that is dropped too.

The cleaned final goes to the watch group, the heard language's group, and (translated) to each reading language.
Partials are never cleaned: they go raw to the heard language's group, and translated as below.

### Translated partials

So a guest reading another language does not wait for the whole phrase, the server also translates the line still
being spoken: for each reading language other than the heard one, and for the big screen when its captions language is
not the heard one. To keep the translation model's load down, a deck gets at most one partial translation every
`Captions:PartialTranslation:IntervalMs` (default `1500`), and never a second while one is still in flight; the
newest partial then wins and the ones in between are not translated (the big screen in another language and guests in
another language skip them). A partial whose translation fails is not sent, and one that comes back after its final is
dropped. Partials are not stored, recorded or revised. Set the key (environment form
`Captions__PartialTranslation__IntervalMs`) to `0` to turn this off: other languages then get finals only, and the big
screen shows raw partials as heard. With a local model that serves one call at a time (llama-server with `-np 1`),
partial translations queue in front of finals, so turn it off or raise the interval there.

**Budget and fallback.** Cleanup gets about 800 ms per line. If it is slower, fails or is off, the line goes out as
heard, with the deck's corrections applied (plain replacements). Cleanup is awaited in the deck's serial queue, so the
next phrase's partials and final wait behind it, at most that 800 ms. A partial already shown for a line that cleanup
drops stays until the next partial or final replaces it, usually within a second or two.

**Off until configured.** Cleanup runs only when a cleanup model endpoint is set. With `Captions:Cleanup:Endpoint` empty
(the default) lines go out as heard, with corrections and text rules still applied.

| Key (`Captions:Cleanup:`) | Default | Meaning |
|---|---|---|
| `Endpoint` | empty | Base URL of the cleanup model. Empty turns cleanup off |
| `ModelId` | `cleanup` | Name recorded on lines and in the admin table |
| `TimeoutMs` | `800` | How long the pipeline waits for a line before using the heard text |
| `LateMs` | `5000` | The cleaner's own budget for a call, and the window in which a late result may revise a line |
| `Parallel` | `1` | Cleanup calls in flight at once (1 or more) |

**Privacy.** Nothing logs caption text or translations: only ids, lengths, outcomes and timings. Run the cleanup model on
your own servers, as with the translation models, so caption text stays there.

### Corrections

Each deck has a corrections list of **heard** and **meant** pairs, for the names the phone always gets wrong.

- The deck owner edits it on the web, on the deck page's subtitle corrections card. Up to 100 pairs; each side is 1 to
  80 characters; **heard** is unique, ignoring case. The card suggests up to 30 technical-looking terms from the slides
  (inline code, camelCase, words with a dot, underscore or slash, letters mixed with digits). Tapping one adds a row
  with that meant value, and the owner types what the phone hears.
- The phone's Subtitles sheet shows the list read-only.
- With cleanup on, the pairs are hints to the cleanup model. When cleanup is off or falls back, they are plain
  replacements: whole words, ignoring case, longest first.
- The API is `GET` and `PUT /api/decks/{id}/corrections`, for the deck's owner only (anyone else gets 404). A `PUT`
  replaces the whole list. A refused `PUT` is a 400 with `error` one of `corrections_missing`, `too_many_corrections`,
  `correction_empty`, `correction_too_long` or `duplicate_heard`, and changes nothing. A saved change adds an activity
  line.

### A guest who joins mid-talk

The server keeps the last 3 final lines per deck and language group, in memory, for the current run only. A guest who
joins mid-talk, or switches language, gets those lines first, so the screen is not blank until the next phrase. They
are not stored and are cleared when captions go off or a new run starts.

### Revisions

A sent final is revised rarely: only when a late cleanup improves it. If cleanup lost the 800 ms race but finishes within
`LateMs` in the same live run, and its text differs from what was sent, the line goes again to every group it went to
(translated again for reading languages) as revision 1. The guest's screen swaps the line quietly, with no animation, in
place. A revision of a line that is no longer on screen is ignored. Moderator edits are not built.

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
- The seed lists the English model (Parakeet), the Thai model (Typhoon ASR 115M) and Silero. Silero is kept in the
  manifest and the phone's model store, but V1 cuts phrases with the energy detector in JavaScript. A build whose
  binding has a native detector can use Silero with no server change.
- The seed is read only into an empty table, so a server that already has rows does not get a new seed entry. Add it in
  the **Speech to text** tab and make it active.
- The Thai files are made by `tools/speech-models/export_typhoon.py` (see its README) from
  `typhoon-ai/typhoon-asr-streaming-115m` and hosted at `joeldickson/typhoon-asr-115m-th-sherpa-onnx`, pinned to a revision.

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

Under it, a **Cleanup** table has one row per cleanup model, counted once per line, not per language, over lines where
cleanup ran: **Lines**, cleanup time **p50** and **p95**, and the shares **Cleaned**, **Dropped** (heard as noise) and
**Fell back** (timed out or failed). It shows "No lines were cleaned in this period." when there are none.

## Privacy

- **No audio is stored.** Audio is decoded on the phone and never uploaded. The app's microphone text says so.
- **The transcript is kept only when the speaker turns on Keep the transcript.** It is off by default. A row is stored
  for each final line (partials are not stored), with language, models and timings, but its text is stored only while
  Keep the transcript is on. The kept text is the raw heard text, including lines cleanup drops as noise, not the
  cleaned text. Nothing in the product shows or exports a kept transcript yet.
- **Cleanup sends only text,** never audio, and only to the endpoint the operator configures. Caption text is not logged.
- **Pausing** stops subtitles at once; the speaker can pause mid-talk.

## Checking it on real phones

See [Live speech, G in the device check](device-check.md#g-live-speech).
