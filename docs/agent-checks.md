# Checking a deck as an agent

`check_deck` looks at slides the way a viewer will: it renders each one in a browser and measures what is drawn. `preview_deck` returns the same findings for the slides it rendered, next to their images. Fix every `error` and `warning`, then check again. A `note` asks you to look at the image; it needs no fix.

## The call

`check_deck` takes `deck` and, optionally, `slides` (slide numbers; all of them when left out) and `language` (a language code such as `"th"`). It returns:

```json
{ "deck": "...", "slides": [1, 2], "languages": ["en", "th"], "findings": [{ "slide": 2, "rule": "overflow", "severity": "error", "source": "measured", "where": "...", "message": "...", "language": "th" }], "measured": true, "error": null }
```

- `measured: true` means every requested slide was rendered, or reported as `renderFailed`. When it is false, read `error`: the renderer was unavailable or timed out. What was not measured is the named slide and the later slides in that language, and every later language (see Translations below); findings from every render that finished stay, including earlier slides in the language that stopped, so a slide that was not rendered in one language can still have measured findings from another. A slide never rendered in any language carries only the stored (write-time) checks. Call again.
- Enums are camelCase. Findings are sorted by slide, then severity, then rule, in the order of the table below.

## Translations

While the deck's translations are off, `languages` is `[]` and every finding's `language` is `null`: the check is the primary language only.

While they are on, `check_deck` checks the primary language, then each language of the deck's list in order, and `languages` lists the codes it checked, in that order. Every finding names the language it was found in in `language`, the primary included.

- The primary renders every requested slide. A translation language renders only the requested slides with at least one current translated line in it. A slide with none (every line missing or out of date) draws exactly as the primary does, so it is not rendered again. A language with no such slide is still listed in `languages`.
- The stored (write-time) checks, such as `fit`, `genericAlt` and `layoutOutsideTemplate`, run once on the primary slots and name the primary. `translate_slides` already checks that each language's lines fit when it writes them.
- If rendering stops in a translation language, `error` names the slide and the language: everything from that slide on, in that language and the ones after it, was not measured.
- A `language` that is neither the primary nor one of the deck's languages is refused before anything renders, naming the languages the deck has. With translations off, only the primary's code is accepted.

Each language renders each of its slides for a few seconds, so check less when you can:

- `language` checks only that language. The primary's code checks only the primary.
- `slides` checks only those slides, in every language (or in the one given).

`preview_deck` takes the same language argument: its images and measured findings are then in that language, and so is its render URL, which it gives only with server previews off.

## Rules and what to do

| Rule | Severity | Meaning | What to do |
| --- | --- | --- | --- |
| `overflow` | error | Content is drawn past the slide, or below the footer. | Shorten the text, or split the slide. |
| `fit` | error | The text no longer fits the layout, for example after `set_look` chose wider fonts. | Shorten it, or pick a layout with more room. |
| `imageNotLoaded` | error | An image did not load in the browser. | Upload it again and update the slide. |
| `renderFailed` | error | The slide's page failed to render, for example an image that does not decode. The other slides are still checked. | Replace the broken image or content, then check again. |
| `smallText` | warning | Text is drawn under 20 px on the 1920x1080 canvas. | Use less text or a layout with larger type. |
| `lowContrast` | warning | Text fails WCAG AA against its solid background (4.5:1 under 28 px, 3.0:1 from 28 px). | Pick a palette with more contrast, or another layout. |
| `imageLowResolution` | warning | An image is drawn more than 1.5 times its natural size. | Upload a larger image. |
| `genericAlt` | warning | The alt text is generic: "image", "photo", a file name or the image id. | Describe what the image shows. |
| `layoutOutsideTemplate` | warning | The slide's layout is not one of its template's layouts. | Use a layout from `create_deck`'s list. |
| `textOnImage` | note | Text sits over an image or gradient, which is not measured. | Look at the PNG from `preview_deck`. |

## A fix pass

1. `check_deck` once the deck is built.
2. Fix the errors first, then the warnings, with `update_slide`.
3. `preview_deck` for the slides you changed, and look at every PNG.
4. `check_deck` again, until there are no errors or warnings.

The deck page shows the same problems to the deck's owners and editors: a count on each thumbnail and a Checks list under the selected slide.
