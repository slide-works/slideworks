# before-after

For what changed across a few things: two dots on one line per row, and the change written at the right, green when it is better and red when it is worse.

## Data

| Field | Type | Notes |
|---|---|---|
| `before` | text, at most 16 characters | The name of the first dot, such as `Before` or `Q1`. |
| `after` | text, at most 16 characters | The name of the second dot, drawn in the accent. |
| `unit` | text, at most 8 characters | Optional. Written with every number: a currency sign (`$ € £ ¥ ฿`) in front, a unit of letters after a space, any other unit (`%`, `°C`) tight behind. In a narrow slot the unit moves to the header (`in min`) and the numbers go bare. |
| `better` | `up` or `down` | Which way is good. `down` for times and costs: a fall is then drawn as better. |
| `rows` | list of 1 to 8 `{ label, before, after }` | `label` is at most 28 characters. `before` and `after` are numbers, negative allowed. All rows share one scale. |

The change is the difference of the two numbers as written, with its sign (`+4`, `−2`, `0`; a change of 0 has no sign and no colour). Colour is never the only sign: the number is always there.

Numbers: one unit and one number of decimals for the whole picture. Numbers are shortened to K, M or B when the largest is at least 10 K (1 M, 1 B) and the smallest that is not 0 is at least a tenth of it (`1,240,000` and `1,260,000` become `1.24M`, `1.26M`, `+0.02M`); otherwise they carry thousands separators. Decimals are the fewest that keep three significant digits, then more until every written change is within 10% of the real one, at most 6 (`0.212` to `0.187` is written `0.212`, `0.187`, `−0.025`).

Slots: the picture is placed by measuring. Type goes from 26 px down to 20 px and long names wrap onto more lines inside their row; the dots always keep a track of at least 160 px. When names, numbers or the two headings still cannot be placed, the picture is refused with the words "shorten the row names, the numbers or the two headings, use fewer rows, or put it in a wider slot".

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
