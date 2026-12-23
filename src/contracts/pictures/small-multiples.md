# small-multiples

For the same small line chart repeated per group, to compare shapes: one panel per group, all on the same scale.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 12 texts, each at most 10 characters | The moments every panel covers. Only the first and the last are written, under each panel. |
| `panels` | list of 2 to 8 `{ name, values, highlight? }` | `name` is at most 24 characters. `values` are numbers, negative allowed, and there must be exactly as many as `x` has labels. Two panels may share a name. |
| `unit` | text, at most 8 characters | Optional. Written with each panel's last value: a currency sign in front, a unit of letters after a space, any other unit tight behind. All panels share one unit and one number of decimals. |
| `average` | `true` or `false` | Optional. Draws the mean of all panels at each x as a thin dotted grey line in every panel, and writes "Average" once, in the panel with the most room. The average is part of the scale. |

Every panel has the same scale: it starts at 0 when no value is below 0, and reaches down to the lowest value (with a zero line) when some are. One panel far above the rest makes the others small, by design: that is what the same scale shows. Above each panel are its name (in full-contrast text) and its last value; a line has a soft fade under it and a dot at its end.

Colour: with no `highlight`, every panel is drawn in the accent. With `highlight: true` on one or more panels, those are in the accent and thicker, and the others are drawn quiet; names and numbers stay in full-contrast text. Colour never says good or bad, because the data does not.

The grid of panels is chosen for the slot by measuring: as large as the panels can be, with even gaps, and the last row starting at the left. A long name wraps to at most three lines and every panel keeps the same plot height.

## What fits

Measured with the longest allowed names (24 characters, German compounds, wide capitals, Thai and Japanese) and 12 x labels:

- Ordinary names (up to about 25 characters such as `Lighthouse air cargo hub`), up to 8 panels, 12 x labels, with or without the average: drawn in all four slots (`image`, `image-points`, `image-right`, `column`).
- The longest names, 8 panels (eight 24-character names such as `Donaudampfschifffahrtsge`, a row of wide capitals, Thai and Japanese), a 6-character first and last x label and the average: drawn in `image` (1680 wide, 4 by 2) and `image-right` (856 wide); refused in `image-points` (936 wide) and `column` (820 wide). In those two, use fewer panels or shorter names.
- A wide unit (`MWh`) takes room from the names; an 8-character unit of capitals can refuse even `image`.
- Text is 22 px or more. A name that does not fit beside its value goes on up to three lines, with the value under it, in every panel alike.

What cannot be placed is refused with the words "use fewer panels, shorter panel names or fewer x labels, put it in a wider slot, or leave the average off".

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
