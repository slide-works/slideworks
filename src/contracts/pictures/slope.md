# slope

For how a few things changed between two moments, as lines between two columns: the one that matters in the accent, the rest quiet.

## Data

| Field | Type | Notes |
|---|---|---|
| `from` | text, at most 16 characters | The first moment, written over the left column, such as `January`. |
| `to` | text, at most 16 characters | The second moment, written over the right column. |
| `unit` | text, at most 8 characters | Optional. Written with every number: `%` tight behind it, a currency sign in front, any other unit after a space. |
| `rows` | list of 2 to 8 `{ label, from, to, highlight? }` | `label` is at most 24 characters. `from` and `to` are numbers, negative allowed, on one shared scale. At most one row has `highlight: true`; it is drawn last, in the accent, so no other line crosses over it. |

The name and the number are written at both ends of every line. Where values are close, the labels are moved apart, with a short leader from the dot to its label, so none overlaps.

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
