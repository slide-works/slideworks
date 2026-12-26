# box-plot

For "how spread out are the values?" across a few groups: one row per group, with the middle half as a box, the typical value marked in it, and a line out to the slow and fast ends.

## Data

| Field | Type | Notes |
|---|---|---|
| `unit` | text, at most 8 characters | Optional. The unit of every value, such as `min`. |
| `of` | text, at most 16 characters | What is counted, in the plural, such as `builds`. |
| `rows` | list of 1 to 8 `{ label, n, p5, p25, p50, p75, p95, highlight }` | `label` is at most 28 characters. `n` is how many values the row has, a whole number from 1. The five percentiles are numbers from -1e12 to 1e12 and must not fall from `p5` to `p95`; equal neighbours are fine. `highlight` is optional, and only one row may be highlighted. The highlighted row is the one the picture explains in words, such as `Half of builds: 11 to 34 min` and `1 in 20: over 58 min`. Without a highlight, the caption must say what the box and the ends of the line are. |
| `compare` | `{ name, value }` | Optional. A line across the rows, such as a target. `name` is at most 16 characters. `value` is a number from -1e12 to 1e12. |

Rows keep the order you send. Work out the percentiles where the data is: SlideWorks checks that they are in order, but can't tell if they are wrong. The words SlideWorks writes in the picture, such as `Typical` and `Half of builds`, are English.

- The ends of the line are the 5th and 95th percentile. Values beyond them aren't drawn.
- A group with `n` under 20 can't support "1 in 20". Don't leave the group out: show all the groups in a table instead.
- Large numbers are shortened for you: `12400000` is written `12.4M` with your unit. Only values near the 1e12 limit need a larger unit, such as days instead of seconds. Send values under about 0.0001 in a smaller unit, because the picture writes at most 6 decimals.

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. The picture is placed by measuring: names go from 28 px down to 20 px, and the count moves from under the name to beside it when the rows get low. A row is at most 112 px tall. A name wraps between words only, so one very long word can get the picture refused. In `image` the two sentences of the highlighted row share a line when both fit, and otherwise the second one goes under the row, as it does in the other slots.

Measured in real renders, with the first row highlighted and a comparison called `Target`.

Rows by name, with `of` `builds` and `unit` `min`:

| Slot | 1 to 8 rows with names of 14 or 22 characters | Names of 28 characters | Names of three words in capital `W` | One word of 28 capital `W` |
|---|---|---|---|---|
| `image` | drawn | drawn | drawn | drawn |
| `image-points` | drawn | drawn | 3 rows drawn, 5 refused | refused |
| `image-right` | drawn | drawn | 5 rows drawn, 8 refused | refused |
| `column` | drawn | 5 rows drawn, 8 refused | 5 rows drawn, 8 refused | refused |

The `of` and `unit` lengths that are drawn, with five rows named `Mobile app`:

| Slot | Values up to 40 | Values from 1,000 to 9,000 |
|---|---|---|
| `image` | `of` 16 and a unit of 8 | `of` 16 and a unit of 8 |
| `image-points` | `of` 16 and a unit of 8 | `of` 16 and a unit of 8 |
| `image-right` | `of` 16 and a unit of 8 | `of` 14 with `min` or `visits`; `of` 10 with `requests` |
| `column` | `of` 16 and a unit of 8 | `of` 12 with `min` or `visits`; `of` 6 with `requests` |

These lengths were measured with `builds-and-tests` cut to length. Wider words of the same length can be refused: if that happens, shorten `of` or the unit, or use `image`.

`of` and a unit of 16 and 8 capital `W` were drawn in `image` only. A refused picture says: `The box plot doesn't fit this slot: shorten the row names, the unit or the name of what is counted, use fewer rows, or put it in a wider slot.`

## Sample

```json
{
  "kind": "box-plot",
  "slot": "image",
  "surface": "light",
  "data": {
    "unit": "min",
    "of": "builds",
    "rows": [
      { "label": "Search", "n": 4210, "p5": 2, "p25": 4, "p50": 6, "p75": 9, "p95": 14 },
      { "label": "Payments", "n": 2640, "p5": 3, "p25": 6, "p50": 10, "p75": 15, "p95": 24 },
      { "label": "Checkout", "n": 3180, "p5": 3, "p25": 6, "p50": 9, "p75": 16, "p95": 31 },
      { "label": "Mobile app", "n": 1920, "p5": 5, "p25": 11, "p50": 19, "p75": 34, "p95": 58, "highlight": true },
      { "label": "Pricing", "n": 870, "p5": 2, "p25": 3, "p50": 5, "p75": 8, "p95": 12 }
    ],
    "compare": { "name": "Target", "value": 10 }
  }
}
```
