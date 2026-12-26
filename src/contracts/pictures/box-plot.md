# box-plot

For "how spread out are the values?" across a few groups: one row per group, with the middle half as a box, the typical value marked in it, and a line out to the slow and fast ends.

## Data

| Field | Type | Notes |
|---|---|---|
| `unit` | text, at most 8 characters | Optional. The unit of every value, such as `min`. |
| `of` | text, at most 16 characters | What is counted, in the plural, such as `builds`. |
| `rows` | list of 1 to 8 `{ label, n, p5, p25, p50, p75, p95, highlight }` | `label` is at most 28 characters. `n` is how many values the row has, a whole number from 1. The five percentiles are numbers from -1e12 to 1e12 and must not fall from `p5` to `p95`; equal neighbours are fine. `highlight` is optional, and only one row may be highlighted. |
| `compare` | `{ name, value }` | Optional. A line across the rows, such as a target. `name` is at most 16 characters. |

Rows keep the order you send. Work out the percentiles where the data is: SlideWorks checks that they are in order, but can't tell if they are wrong. The words SlideWorks writes in the picture, such as `Typical` and `Half of builds`, are English.

- The ends of the line are the 5th and 95th percentile. Values beyond them aren't drawn.
- A row with `n` under 20 can't support "1 in 20". Use a table instead.
- Write a very large number in a larger unit: `12.4` with `unit` `M`, not `12400000`.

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
