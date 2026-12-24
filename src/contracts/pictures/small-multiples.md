# small-multiples

For the same small line chart repeated per group, to compare shapes: one panel per group, all on the same scale.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 12 texts, each at most 10 characters | The moments every panel covers. Only the first and the last are written, under each panel. |
| `panels` | list of 2 to 8 `{ name, values, highlight? }` | `name` is at most 24 characters. `values` are numbers, negative allowed, and there must be exactly as many as `x` has labels. Two panels may share a name. |
| `unit` | text, at most 8 characters | Optional. Written with each panel's last value: a currency sign in front, a unit of letters after a space, any other unit tight behind. All panels share one unit and one number of decimals: 3 and 2.1 read `3.0 days` and `2.1 days`, and a panel at 3,000 beside a panel at 3 reads `3,000 days` and `3 days`. K, M or B is used only when no value becomes unreadable by it (`0.8K` is used, `0.0008M` never). |
| `average` | `true` or `false` | Optional. Draws the mean of all panels at each x as a thin dotted grey line in every panel, and writes "Average" once, where it is closest to the average line and clear of every other line, dot and text, in a panel whose own line differs from the average line. Where no panel does (every panel holds the same data), "Average" is not written and the words keep it. The average is part of the scale. |

Every panel has the same scale: it starts at 0 when no value is below 0, and reaches down to the lowest value (with a zero line) when some are. One panel far above the rest makes the others small, by design: that is what the same scale shows. Above each panel are its name (in full-contrast text) and its last value; a line has a soft fade between it and the zero line, on both sides of the zero line when the line crosses it, and a dot at its end. The zero line is the only rule drawn at the bottom of a panel.

Colour: with no `highlight`, every panel is drawn in the accent. With `highlight: true` on one or more panels, those are in the accent and thicker, and the others are drawn quiet; names and numbers stay in full-contrast text. Colour never says good or bad, because the data does not.

The grid of panels is chosen for the slot by measuring: as large as the panels can be, with even gaps, and the last row starting at the left. A long name wraps to at most three lines and every panel keeps the same plot height.

## What fits

Measured in real renders with ordinary names (words such as `Harbour inland rail`), 8 panels, 12 x labels, the unit `days`. Each cell is the longest name, in characters, that was drawn out of 24, 20, 16, 12 and 8, the same with and without the average. 4 and 6 panels take more. Names are at most 24 characters; the first and last x label are each written whole.

| Slot | First and last x label `Jan`, `Aug` (3) | `Q1 2022`, `Q2 2022` (7) | `2026-01-01`, `2026-12-31` (10) |
|---|---|---|---|
| `image` (1680 x 580) | 24 | 24 | 24 |
| `image-points` (936 x 580) | 24 | 24 | 16 |
| `image-right` (856 x 840) | 24 | 24 | 24 |
| `column` (820 x 620) | 24 | 20 | refused at every name length |

- A wide unit (`MWh`, `minutes`) or a wide value takes room from the names; a value is written under its name only when it fits the panel's width.
- The longest names (eight 24-character names such as `Donaudampfschifffahrtsge`, a row of wide capitals, Thai and Japanese), a 6-character first and last x label and the average: drawn in `image` and `image-right`; refused in `image-points` and `column`.
- Text is 22 px or more. A name that does not fit beside its value goes on up to three lines, with the value under it, in every panel alike.

What cannot be placed is refused, and the words say what makes it draw, found by trying each change on this picture: a shorter first and last x label, shorter panel names, a shorter unit, fewer panels, a wider slot, or leaving the average off. When none of them is enough alone, it names the changes to make together.

## Sample

```json
{
  "kind": "small-multiples",
  "slot": "image",
  "surface": "light",
  "data": {
    "x": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"],
    "panels": [
      { "name": "Search", "values": [8.2, 7.1, 6.0, 5.2, 4.1, 3.3, 2.6, 2.1] },
      { "name": "Checkout", "values": [10.4, 9.8, 8.3, 7.0, 5.9, 4.8, 4.1, 3.4] },
      { "name": "Payments", "values": [11.2, 10.9, 10.1, 9.2, 8.6, 7.7, 6.9, 6.2] },
      { "name": "Inventory", "values": [7.6, 7.4, 7.0, 6.1, 5.6, 5.1, 4.4, 3.9] },
      { "name": "Pricing", "values": [9.4, 8.9, 8.7, 8.8, 8.1, 7.9, 7.6, 7.4] },
      { "name": "Identity", "values": [7.1, 6.6, 5.9, 5.5, 5.0, 4.2, 3.8, 3.0] }
    ],
    "unit": "days",
    "average": true
  }
}
```
