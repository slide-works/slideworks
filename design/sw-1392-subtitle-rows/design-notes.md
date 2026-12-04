# SW-1392 Subtitles in two fixed rows that roll up: design notes

Mockups: `sw-1392-mockups.html`. Open it in a browser and it plays: one talk drives the big screen, the guest phone held sideways and the guest phone held upright at the same time. The page has these controls:

- **Now / New** compares the new rows with what main does today (bce50bf4).
- **Guides** shows the fixed top edge, the two rows, the "almost full" zone and how full each line is.
- **English / Thai** switches the talk's language.
- **Tuning** has the timings and the alternatives to each decision.

The query string freezes the demo for screenshots: `?t=12&mode=now&lang=th&guides`. The PNGs in `png/` are section screenshots at 1300 px wide. Joel reviewed the mockups on 2026-12-04 and took every recommendation, so Q1–Q8 became D1–D8.

## The rules

1. **The top never moves.** The box has a fixed size and position. It shows and fades where it is.
2. **At most two lines**, on every screen.
3. **Always left-aligned**, never centred, so a line never moves sideways as it grows.
4. **A new line starts when the current one is almost full:** when the next word won't fit, or when the line is already 90% full.
5. **Roll up by one row.** When a third line is needed, line 2 moves up to become the top line, the old top line leaves, and the new line is written on the bottom row.
6. **Silence fades the lines.** After 4 s with no words the top line fades where it is, the other fades 2 s later, then the box fades.

## Today on main

| Rule | Big screen (`CaptionsLayer`) | Phone sideways (`LandscapeCaptions`) | Phone upright (`SubtitleStrip`) |
|---|---|---|---|
| Top never moves | Yes: fixed box since #100 | No: a stack anchored at the bottom, so its top moves as lines wrap | No: the strip grows with its lines, so the page under it moves |
| Two lines | Yes | No: the last two finals, each wrapping freely | No: the last two finals plus the partial line |
| Left-aligned | Yes | No: centred | Yes |
| New line when almost full | The paragraph wraps wherever the browser breaks it, and a final can re-wrap the line being read | One line per final | One paragraph per final |
| Roll up one row | Yes (track offset) | Lines swap in place | Lines swap in place |
| Silence fades | No | No | No |

## Decisions (2026-12-04)

- **D1. Screens:** all three get the new rows: the big screen, the phone sideways (Over and Below) and the upright strip. One row layout everywhere.
- **D2. Almost full:** a row closes at 90% full, or when the next word won't fit. This leaves a ragged right edge, like TV captions.
- **D3. Silence:** after 4 s of silence the top line fades in place over 700 ms, then the other line 2 s later. A roll up takes 280 ms, as today.
- **D4. After a full fade:** the first new line goes on the top row, so the first roll up comes at line 3.
- **D5. After a part fade:** if only the top line has faded, the line left rolls up and the new line goes under it. Any speech after a silence at least as long as the fade time starts a new line.
- **D6. Empty box:** it fades out in place and comes back in the same place. The upright strip keeps its two-row height, and only the text fades.
- **D7. Words as heard:** words appear from the growing partial, a little dimmer until the phrase is final.
  - Only the row being written can change. Rows that have rolled up are frozen.
  - If a revised word no longer fits on its row, it moves to a new line.
- **D8. Listen, phone sideways:** keep the rows, and tint the words being read violet as the voice moves through them.

## Planning notes

- **One row layout.** Put a shared module in `src/SlideWorks.Client/src/captions/`, such as `rowLayout.ts`. Words and times go in; rows come out: which row each word is on, when the rows roll up, and when each line fades.
  - Make it a pure function of the feed plus a clock (`performance.now`), so Vitest can cover it like `rollUp.ts`.
  - The three screens render its rows at their own font and width.
  - The mockup's `Rows` class is a working reference.
- **Words.** A word is a segment of the partial's text from `Intl.Segmenter` with the line's language. Thai breaks between words, never inside one, and the punctuation after a word stays attached to it.
- **Measuring.** Measure each line with a canvas `measureText` in the box's font, after `document.fonts.ready`, so the rows don't depend on layout reflow. Measure again when the box width changes (rotation, resize). Rows already shown keep their breaks; only new rows use the new width.
- **Revisions.** The feed's partial is replaced as a whole (`reduceCaptions`).
  - Match the new partial's words against the row being written. Words there can change. A change on a row that has rolled up is dropped.
  - A final with a higher revision for a line that has rolled up (SW-1149 C4) is dropped in the same way.
- **Silence** is measured from the last word added to the rows, not from the last hub event.
- **`CaptionsLayer`.** The rows replace the flowing paragraph, the track offset and the block dropping (`rollUp.ts` goes). The box keeps its place, size and font (`bottom: 28px`, two rows of 55 px, 44 px text). Caption debug's side-by-side box is unchanged.
- **`LandscapeCaptions`.**
  - Over mode: a fixed box at the bottom left, about 70% of the slide wide, left-aligned, with its top fixed.
  - Below mode: the same rows in the `h-16` band.
  - Listen (D8): the words of the line being read get a violet tint, replacing the line edge and the dimmer next line.
- **`SubtitleStrip`.** The text area is a fixed two-row box under the header row. The "not translated" marker becomes a small tag after the line's last word.
- **Mobile app.** The speaker app's Subtitles sheet and the guest page in the app are WebViews or have their own text. Check the native "Just heard" box (#97) when planning. It is out of scope unless it shows the room's lines.
- **Tests.**
  - Vitest for the row layout: break at the mark, roll up, fade order, part fade, Thai segmenting, a revision that no longer fits.
  - Playwright CT screenshots for each screen at fixed times. Use a fake clock, as the mockup does with `?t=`.
  - CI makes the baselines.
