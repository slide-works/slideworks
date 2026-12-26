# confidence-interval

For "did the experiment work?": one row per result, with the effect as a dot on a bar that shows the range the real effect probably lies in, against a line for no change.

## Data

| Field | Type | Notes |
|---|---|---|
| `unit` | text, at most 8 characters | Optional. The unit of every effect, such as `pts` or `%`. |
| `of` | text, at most 16 characters | Who or what was measured, in the plural, such as `people`. |
| `period` | text, at most 24 characters | How long it ran, such as `14 days`. |
| `level` | number, 50 to 99.9 | Optional. The confidence level. Left out means 95. |
| `better` | `up` or `down` | Which way is good. `down` for times and costs. |
| `rows` | list of 1 to 8 `{ label, n, effect, low, high }` | `label` is at most 28 characters. `n` is how many were measured for that row, both sides of the comparison together: a whole number from 1. `effect`, `low` and `high` are numbers from -1e12 to 1e12: `low` is below `high`, and `effect` lies between them or on an end. |

The numbers are differences, so no change is 0. Send a ratio as a change in percent: a ratio of 1.04 is `4` with `unit` `%`. One picture holds one measure in one unit, so conversion and page speed need two pictures. Rows keep the order you send.

Work out the effects and intervals where the data is: SlideWorks checks that they are in order, but can't tell if they are wrong. SlideWorks words the result of each row from its interval (better, worse or no clear change), so don't write it yourself. An `effect`, `low` or `high` that isn't 0 but would be written as 0 (the picture writes at most 6 decimals) is refused: send every row in a smaller unit, or give that row its own picture. The words SlideWorks writes in the picture, such as `No clear change`, are English.

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. Measured in real renders, with `unit` `pts`, `of` `people`, `period` `14 days`, numbers of one decimal and ordinary letters. The table holds for one decimal only:

| Slot | 1 to 7 rows, names of up to 28 characters | 8 rows, names of up to 28 characters | 8 rows of 28 capital `W` |
|---|---|---|---|
| `image` | drawn | drawn | drawn |
| `image-points` | drawn | names of up to 19 characters | refused |
| `image-right` | drawn | drawn | refused |
| `column` | drawn | names of up to 18 characters | refused |

A name wraps onto more lines only between words and only where its row has the height, so one very long word can refuse the picture in a narrow slot.

- `period`: 24 capital `W` were drawn in every slot with 5 rows of short names. A long one takes a second line, and with 8 rows that was refused in `column`.
- `unit`: `sessions` with 7 or 8 rows of `All visitors` was drawn in every slot. 8 capital `W` with 8 rows were refused in `image-points`.
- `of`: `mobile visitors` with 7 or 8 rows of `All visitors` was drawn in every slot. With `All visitors` and all three results, 16 capital `W` were refused in `image-right` and `column` even with one row, and in `image-points` from 6 rows.
- Together: with `unit` `sessions`, `of` `mobile visitors` and 28-character names, 7 rows were refused in `image-points` and `column`, and 8 rows too. `image-right` drew them.
- Numbers: every number gets as many decimals as the finest one needs, so one long decimal widens them all. Round before you send. With four decimals and 28-character names, `column` refused 6 rows and more, `image-points` 7 and more, and `image-right` 8.
- Thousands and more: every end of every range is written over its bar, so use fewer rows in a narrow slot. With rows like `+12.4K pts` (`-3.1K to +27.9K`), `of` `sessions` and 28-character names, `column` and `image-points` refused 8 rows, and with the unit `sessions` too, `column` refused 6 and more and `image-points` 7 and more.
- Rows wholly above 0 beside rows wholly below it need room for their words on both sides of 0. With 8 rows, long names, long numbers and `of` `sessions`, such files were refused in `image-right` too.

The refusal reads: `Rendering failed: The confidence interval picture doesn't fit this slot: shorten the row names, the unit, the period or the name of what is counted, use fewer rows, or put it in a wider slot.`

## Sample

```json
{
  "kind": "confidence-interval",
  "slot": "image",
  "surface": "light",
  "data": {
    "unit": "pts",
    "of": "people",
    "period": "14 days",
    "level": 95,
    "better": "up",
    "rows": [
      { "label": "All visitors", "n": 28000, "effect": 2.0, "low": 1.3, "high": 2.7 },
      { "label": "Phone", "n": 16400, "effect": 2.6, "low": 1.7, "high": 3.5 },
      { "label": "Desktop", "n": 9800, "effect": 1.5, "low": 0.3, "high": 2.7 },
      { "label": "Tablet", "n": 1800, "effect": -0.9, "low": -3.7, "high": 1.9 }
    ]
  }
}
```
