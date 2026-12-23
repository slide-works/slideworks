# stacked

For how a total is made up, and how the mix moves: columns made of two to four parts, with the part that matters on the baseline in the accent and the rest pale above it.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 12 texts, at most 12 characters each | One column each, such as months. |
| `series` | list of 2 to 4 `{ name, values, highlight? }` | `name` is at most 24 characters. `values` has one number per `x`, 0 or more. At most one series has `highlight: true`; with none the first is the one that matters. It sits on the baseline so its growth reads against a flat floor. Names are written beside the last column. |
| `unit` | text, at most 8 characters | Optional. Written with every number as the chart layouts write it: a currency sign (`$ € £ ¥ ฿`) in front, a unit of letters after a space (`12.35M visits`), any other unit (`%`, `°C`) tight behind (`71%`). |

The total is written over the first and the last column only, never over the ones between. It is the sum of that column's parts, rounded once, so the axis, the label and the spoken words agree. Numbers follow the chart layouts' scale rules (`slides/charts/scale.ts`): the axis and the totals share one unit, `K`, `M` or `B`, when the largest tick is at least 1,000 of it (so a total of 12,350,000 is written `12.35M`); a total keeps at most 4 significant digits and never fewer decimals than the axis step needs; then the unit goes where its kind says: `$12.35M`, `฿12.35M`, `71%`, `12.35M visits`. Write the data in plain numbers (`12350000`), never as `12.35M` text. A part may be 0: the rounded top of the column is then on the topmost part that is drawn.

When the data does not fit, the picture is refused with `Rendering failed: ...` or `Too much for this picture: "<the text>" doesn't fit. Use fewer or shorter entries, or a larger slot.`

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. The picture is drawn at its slot's size and never scaled, so its text is 20 px or more. Measured in real renders with ordinary letters, 12 columns:

| Slot | x labels written for 12 `x` of 3 / 6 / 12 characters | 4 series, names of 8 to 24 characters | 3 series, totals such as `15.33M visits`, 12-character `x` |
|---|---|---|---|
| `image` | 12 / 12 / 6 | drawn | drawn |
| `image-points` | 6 / 6 / 3 | drawn | drawn |
| `image-right` | 6 / 4 / 3 | drawn | drawn |
| `column` | 6 / 4 / 3 | drawn | drawn |

Only some of the `x` labels are written when they do not all fit, always the first and the last, none turned and none over another, so long labels cost labels, not a refusal. The totals are two texts, over the first and the last column; they are set at 32 px, smaller (never under 20) when one is wider than its column's room, and shifted away from the neighbouring column, so none lies over another text or over a bar. A name of 24 characters with 4 series took `image-right` and `column` down to 4 written x labels, and was drawn.

What is refused, measured with names of 12 capital `W`, the widest letters, and a unit of 8 `W`: `image-points`, `image-right` and `column` (`Too much for this picture: "WWWWWWWWWWWW" doesn't fit. Use fewer or shorter entries, or a larger slot.` with 12, 11 and 10 `W` quoted); `image` draws it. Names of capitals take the room beside the last column first (up to half the picture), so write names of 12 characters or fewer in letters that are wide. Ordinary names of 24 characters are always safe with 4 series.

## Sample

```json
{
  "kind": "stacked",
  "slot": "image",
  "surface": "light",
  "data": {
    "x": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "series": [
      { "name": "New pipeline", "values": [8, 14, 30, 52, 81, 118, 160, 204, 251, 296, 338, 371], "highlight": true },
      { "name": "Old pipeline", "values": [96, 99, 104, 101, 96, 90, 78, 66, 52, 40, 29, 21] },
      { "name": "By hand", "values": [78, 75, 70, 64, 58, 51, 44, 37, 30, 24, 19, 16] }
    ]
  }
}
```
