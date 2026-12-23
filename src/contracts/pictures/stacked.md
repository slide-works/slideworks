# stacked

For how a total is made up, and how the mix moves: columns made of two to four parts, with the part that matters on the baseline in the accent and the rest pale above it.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 12 texts, at most 12 characters each | One column each, such as months. |
| `series` | list of 2 to 4 `{ name, values, highlight? }` | `name` is at most 24 characters. `values` has one number per `x`, 0 or more. At most one series has `highlight: true`; with none the first is the one that matters. It sits on the baseline so its growth reads against a flat floor. Names are written beside the last column. |
| `unit` | text, at most 8 characters | Optional. Written with every number: `%` tight behind it, a currency sign in front, any other unit after a space. |

The total is written over the first and the last column. It is the sum of that column's parts, rounded once, so the axis, the label and the spoken words agree.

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
