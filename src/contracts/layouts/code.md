Surface: either. Steps: one per `focus` item when `reveal` is `one-by-one`.

## code

A code window with 1–12 lines (9 with a callout, 110 characters across, 50 each side with before and after), light or dark. Add after for before and after side by side. Lines can light up, one per step, while the rest dim.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `kicker` | text | no | up to 60 chars |  |
| `headline` | text | yes | up to 100 chars |  |
| `emphasis` | emphasis | no | 1–3 entries, each `text` (up to 60 chars; the phrase must occur exactly once in its target), `tone` and optional `in`; targets `headline` | Phrases of the slide's display text drawn in a tone. Each must occur exactly once in the text it is in |
| `code` | object | yes |  |  |
| `code.text` | code | yes | up to 12 lines, up to 1500 chars, spaces kept, no tabs |  |
| `code.language` | `csharp` or `typescript` or `javascript` or `tsx` or `json` or `yaml` or `sql` or `bash` or `python` or `go` or `java` or `kotlin` or `scala` or `swift` or `rust` or `html` or `css` or `text` | yes |  |  |
| `code.file` | code | no | up to 1 lines, up to 60 chars, spaces kept, no tabs |  |
| `code.label` | text | no | up to 24 chars |  |
| `code.added` | list of whole number | no | 1–12 items; each 1 to 12 | Line numbers drawn as added, 1 is the first line |
| `code.removed` | list of whole number | no | 1–12 items; each 1 to 12 | Line numbers drawn as removed, 1 is the first line |
| `after` | object | no |  | Makes it before and after: code is the before, after is drawn beside it. Not allowed with focus |
| `after.text` | code | yes | up to 12 lines, up to 1500 chars, spaces kept, no tabs |  |
| `after.language` | `csharp` or `typescript` or `javascript` or `tsx` or `json` or `yaml` or `sql` or `bash` or `python` or `go` or `java` or `kotlin` or `scala` or `swift` or `rust` or `html` or `css` or `text` | yes |  |  |
| `after.file` | code | no | up to 1 lines, up to 60 chars, spaces kept, no tabs |  |
| `after.label` | text | no | up to 24 chars |  |
| `after.added` | list of whole number | no | 1–12 items; each 1 to 12 | Line numbers drawn as added, 1 is the first line |
| `after.removed` | list of whole number | no | 1–12 items; each 1 to 12 | Line numbers drawn as removed, 1 is the first line |
| `focus` | list of object | no | 1–5 items | Lines of code to light up while the others dim. With reveal one-by-one each is a step |
| `focus[].from` | whole number | yes | 1 to 12 | The first line to light up, 1 is the first line of code |
| `focus[].to` | whole number | yes | 1 to 12 | The last line to light up, at least from |
| `reveal` | `all` or `one-by-one` | no |  | 'one-by-one' shows one item per step; 'all' (the default) shows them all at once |
| `callout` | block `callout` | no |  |  |
| `callout.tone` | `accent` or `positive` or `negative` or `inverse` | yes | aliases `good` = `positive`, `bad` = `negative`, `info` = `accent` | Colours from the deck's palette |
| `callout.fill` | `soft` or `solid` | no | default `soft` | 'soft' (the default) tints it; 'solid' fills it with the tone's colour |
| `callout.text` | text | yes | up to 220 chars |  |
| `callout.reveal` | `with-slide` or `last` | no | default `with-slide` | 'with-slide' (the default) shows it with the slide; 'last' shows it as one more step after the others |
