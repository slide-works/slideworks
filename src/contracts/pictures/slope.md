# slope

For how a few things changed between two moments, as lines between two columns: the one that matters in the accent, the rest quiet.

## Data

| Field | Type | Notes |
|---|---|---|
| `from` | text, at most 16 characters | The first moment, written over the left column, such as `January`. |
| `to` | text, at most 16 characters | The second moment, written over the right column. |
| `unit` | text, at most 8 characters | Optional. Written with every number: a currency sign (`$ € £ ¥ ฿`) in front, a unit of letters after a space, any other unit (`%`, `°C`) tight behind. Numbers share one unit and one number of decimals and are shortened to K, M or B as in before-after. |
| `rows` | list of 2 to 8 `{ label, from, to, highlight? }` | `label` is at most 24 characters. `from` and `to` are numbers, negative allowed, on one shared scale. At most one row has `highlight: true`; it is drawn last, in the accent, so no other line crosses over it. |

The name and the number are written at both ends of every line. Where values are close, the labels are moved apart, with a short leader from the dot to its label, so none overlaps and no two leaders cross. Type goes from 28 px down to 22 px, so eight ordinary names are readable in the narrow slots; a name stays on one line where it fits. Two long headings are drawn ending at the left column and starting at the right one when they would meet. What still cannot be placed is refused with the words "shorten the row names or the two headings, use fewer rows, or put it in a wider slot".

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. Measured in real renders, with ordinary letters and then capital `W`, the widest letters:

| Slot | 2, 5 or 8 rows with names of 12, 18 and 24 characters | 8 rows of 24 capital `W` | 3 rows of 24 `W`; headings of 16 `W` |
|---|---|---|---|
| `image` | drawn | drawn | drawn |
| `image-points` | drawn | drawn | drawn |
| `image-right` | drawn | drawn | drawn |
| `column` | drawn | refused | drawn |

Only 8 rows of names made of 24 wide letters in `column` are refused, with `Rendering failed: The slope picture doesn't fit this slot: shorten the row names or the two headings, use fewer rows, or put it in a wider slot.` Ordinary names of 24 characters and 8 rows are drawn in all four slots, one name to a row.

## Sample

```json
{
  "kind": "slope",
  "slot": "image",
  "surface": "light",
  "data": {
    "from": "January",
    "to": "December",
    "rows": [
      { "label": "Builds", "from": 38, "to": 81, "highlight": true },
      { "label": "Local setup", "from": 51, "to": 75 },
      { "label": "Code review", "from": 65, "to": 70 },
      { "label": "On-call", "from": 71, "to": 66 },
      { "label": "Docs", "from": 45, "to": 58 }
    ]
  }
}
```
