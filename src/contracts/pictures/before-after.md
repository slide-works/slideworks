# before-after

For what changed across a few things: two dots on one line per row, and the change written at the right, green when it is better and red when it is worse.

## Data

| Field | Type | Notes |
|---|---|---|
| `before` | text, at most 16 characters | The name of the first dot, such as `Before` or `Q1`. |
| `after` | text, at most 16 characters | The name of the second dot, drawn in the accent. |
| `unit` | text, at most 8 characters | Optional. Written with every number: `%` tight behind it, a currency sign in front, any other unit after a space. |
| `better` | `up` or `down` | Which way is good. `down` for times and costs: a fall is then drawn as better. |
| `rows` | list of 1 to 8 `{ label, before, after }` | `label` is at most 28 characters. `before` and `after` are numbers, negative allowed. All rows share one scale. |

The change is `after` minus `before`, always written with its sign (`+4`, `−2`, `0`). Colour is never the only sign: the number is always there.

## Sample

```json
{
  "kind": "before-after",
  "slot": "image",
  "surface": "light",
  "data": {
    "before": "Before",
    "after": "After",
    "unit": "min",
    "better": "down",
    "rows": [
      { "label": "Search", "before": 42, "after": 14 },
      { "label": "Checkout", "before": 38, "after": 11 },
      { "label": "Payments", "before": 31, "after": 16 },
      { "label": "Inventory", "before": 27, "after": 29 },
      { "label": "Pricing", "before": 22, "after": 22 }
    ]
  }
}
```
