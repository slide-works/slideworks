# line

For a metric over time: one to four lines, with the one that matters in the accent and the others pale behind it.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 24 texts, at most 12 characters each | The points along the bottom, such as months. With many, some are skipped and none is turned. |
| `series` | list of 1 to 4 `{ name, values, highlight? }` | `name` is at most 24 characters. `values` has one number per `x`. At most one series has `highlight: true`; with none the first is the one that matters. Names sit at the line ends, and the last value of the highlighted line is written out. |
| `compare` | `{ name, values }` | Optional. A thin dotted grey line to compare to, such as a plan or last year. `values` has one number per `x`. |
| `unit` | text, at most 8 characters | Optional. Written with every number: `%` tight behind it, a currency sign in front, any other unit after a space. |
| `marker` | `{ at, label }` | Optional. A thin vertical line at one `x` (`at` must be one of them) with a note of at most 24 characters over it, such as a launch. |

Values may be negative or equal. Numbers are written with at most two decimals, and large ones as 1.2M.

## Sample

```json
{
  "kind": "line",
  "slot": "image",
  "surface": "light",
  "data": {
    "x": ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "series": [
      { "name": "Migrated", "values": [12, 19, 31, 44, 58, 71], "highlight": true },
      { "name": "Pilot teams", "values": [10, 14, 20, 26, 31, 35] }
    ],
    "compare": { "name": "Plan", "values": [15, 28, 41, 54, 67, 80] },
    "unit": "%",
    "marker": { "at": "Oct", "label": "New tooling" }
  }
}
```
