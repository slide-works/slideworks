# SlideWorks design

The look is called Cobalt: near-white pages, white cards with thin grey borders, dark ink and one cobalt blue accent. Title, divider and closing slides are dark navy. Headings on slides are Plus Jakarta Sans and body text is Inter. Slides are roomy, drawn at 1920 × 1080 and scaled to fit. The app around them is compact, with 13 px text in its buttons and fields, 8 px corners, and borders rather than shadows on its panels. There is no light and dark switch: the library, deck and admin pages are always light, the player, presenter view and phone app are always dark, and nothing follows the system theme. A deck can use another palette (Ember, Plum, Midnight or a template's own), which changes its slides but not the app's pages.

The values are in [`tokens.css`](../src/SlideWorks.Client/src/theme/tokens.css) (`src/SlideWorks.Client/src/theme/tokens.css`). Read them from there, not from a mockup.

The file also has a dark theme, with the Midnight palette's values, for mockups and other pages outside the app. A page that loads the file follows the system theme, and `data-theme="light"` or `data-theme="dark"` on `<html>` forces one. The app's `index.html` forces light, so its screens never use the dark values.

## Colour rules

- **Slides use tokens only.** Every colour and font under `src/SlideWorks.Client/src/slides/` is a `var(--sw-…)`, because the deck's palette replaces the values. `slidesUseTokens.test.ts` fails on a literal.
- **The app has its own colours.** Pages, dialogs and forms use the Tailwind colours in `index.css` (`bg-panel`, `text-ink-muted`, `border-edge`). Some share a name with a slide token but not its value: `--color-ink` is `#1b2230` and `--sw-ink` is `#111827`.
- **Cobalt (`--sw-accent`) is for the main action, links, the focus ring and emphasis.** Text on it is `--sw-on-accent`. On a dark slide, accent text is `--sw-accent-glow`, because the light theme's cobalt on navy is only 3.4:1.
- **Pale fills take their dark partner as text:** `--sw-accent-light` with `--sw-accent-dark`, and `--sw-good-soft`, `--sw-bad-soft` and `--sw-warn-soft` with the matching `-ink`.
- **Green, red and orange mean good, bad and warning.** Don't use them as decoration. `--sw-dd`, a darker orange, marks deep dives only.
- **Orange (`--sw-warn`) is too light for text** on light paper or a light card. Use it for bars, borders and icons, and `--sw-warn-ink` for words.
- **Deleting uses `.btn-danger`** in the app, in place of `.btn-primary`.

## Text sizes

Sizes are in px on the 1920 × 1080 slide, so a slide shown at half size has half-size text.

| Token | Size | Used for |
|---|---|---|
| `--sw-text-xs` | 16 | Badges and small labels |
| `--sw-text-sm` | 20 | Captions and notes under a chart or picture |
| `--sw-text-base` | 24 | Text in cards |
| `--sw-text-lg` | 28 | Text in large cards, callouts |
| `--sw-text-xl` | 32 | The line above a headline, headings in a diagram |
| `--sw-text-2xl` | 40 | The line under a big number or a divider's title |
| `--sw-text-3xl` | 64 | The headline of a content slide |

The slide styles still write these sizes as numbers, and some layouts use a size between two steps. Pick from the scale for anything new. The app's pages use smaller text: 13 px (`text-meta` in `index.css`) and Tailwind's sizes.

## Contrast

WCAG ratios for `tokens.css`, cut to one decimal place. Text needs 4.5:1. Icons, borders, the focus ring and large text need 3:1.

| Colour | Light, on `--sw-paper` | Light, on `--sw-card` | Dark, on `--sw-paper` | Dark, on `--sw-card` | Use as text |
|---|---|---|---|---|---|
| `--sw-ink` | 16.6 | 17.7 | 15.5 | 14.0 | Yes |
| `--sw-muted` | 5.6 | 5.9 | 7.3 | 6.6 | Yes |
| `--sw-accent` (also the focus ring) | 5.1 | 5.5 | 6.6 | 5.9 | Yes |
| `--sw-good` | 4.7 | 5.0 | 10.5 | 9.5 | Yes |
| `--sw-bad` | 4.5 | 4.8 | 6.6 | 5.9 | Yes |
| `--sw-warn` | 3.3 | 3.5 | 8.1 | 7.3 | Not in light, use `--sw-warn-ink` |

| Text | On | Light | Dark |
|---|---|---|---|
| `--sw-on-accent` | `--sw-accent` | 5.5 | 6.8 |
| `--sw-accent-dark` | `--sw-accent-light` | 8.6 | 9.1 |
| `--sw-ink` | `--sw-chip` | 15.6 | 12.5 |
| `--sw-muted` | `--sw-chip` | 5.2 | 5.9 |
| `--sw-good-ink` | `--sw-good-soft` | 6.4 | 10.2 |
| `--sw-bad-ink` | `--sw-bad-soft` | 7.2 | 8.4 |
| `--sw-warn-ink` | `--sw-warn-soft` | 6.3 | 8.6 |
| `--sw-night-ink` | `--sw-night` | 18.9 | 20.1 |
| `--sw-night-2` | `--sw-night` | 12.7 | 13.5 |
| `--sw-night-muted` | `--sw-night` | 6.4 | 6.8 |
| `--sw-accent-glow` | `--sw-night` | 9.8 | 10.4 |

These tables are typed by hand, so update them when a value in `tokens.css` changes. The build checks every built-in palette against the pairs in `src/contracts/contrast-pairs.json`, which don't include `--sw-warn`, or `--sw-good` and `--sw-bad` as text on paper or a card.

## Before you build a new panel, dialog or page

Answer these in the brief, and draw each answer in a `screenshot:` test:

- What does it look like empty, with one item, with more than fits, and in each status it can show?
- What happens to it while the deck is live, for the owner, the audience and the phone remote?
- What does it look like on a phone, upright and sideways? Hiding it there is a decision for the owner of the Feature.
- Is it on a light screen or a dark one? Copy from a component on the same kind of screen. The `presenter/` folders are dark.

`test-ct` leaves screenshots out. Run `tools/agent/ct-preview` and open the pictures next to the mock-up.

## Files

| File | What it holds |
|---|---|
| [`design-system.json`](design-system.json) | The manifest: which token plays which role, the scales, and the paths to the logo and the screenshots |
| [`src/SlideWorks.Client/src/theme/tokens.css`](../src/SlideWorks.Client/src/theme/tokens.css) | The slide tokens, in light (Cobalt, the default) and dark (Midnight): colours, fonts, text sizes, spacing, corners and shadow |
| [`src/SlideWorks.Client/src/index.css`](../src/SlideWorks.Client/src/index.css) | The web app's own colours, buttons, fields and status pills |
| [`src/SlideWorks.Mobile/src/theme/`](../src/SlideWorks.Mobile/src/theme/) | The phone app's dark theme. `tokens.generated.ts` is generated from `tokens.css` by `pnpm run tokens` |
| [`src/contracts/palettes.json`](../src/contracts/palettes.json) | The built-in palettes |
| [`docs/looks.md`](../docs/looks.md) | How a deck's template and palette work |
| [`brand/`](brand/) | The logo, app icon, favicon and social cards |
| `src/SlideWorks.Client/src/**/*.spec.tsx-snapshots/` | Screenshots of the built screens, which the component tests compare against |
| [`features.md`](features.md) | Mockups and decisions for older Features. Newer ones are on the Feature in ShipLean. |
