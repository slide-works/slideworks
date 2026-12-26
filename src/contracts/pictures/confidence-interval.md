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

Work out the effects and intervals where the data is: SlideWorks checks that they are in order, but can't tell if they are wrong. SlideWorks words the result of each row from its interval (better, worse or no clear change), so don't write it yourself. The words SlideWorks writes in the picture, such as `No clear change`, are English.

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
