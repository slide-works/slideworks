# trace

For where the time went: one bar per step on a shared time axis, indented under its parent, with each length written beside its bar.

## Data

| Field | Type | Notes |
|---|---|---|
| `unit` | `ms` or `s` | The unit of every start, duration and total. |
| `spans` | list of 1 to 14 | The bars, top to bottom in the order given. A parent comes before its children. |
| `spans[].name` | text, at most 32 characters | Unique among spans. Written at the left, indented under its parent. |
| `spans[].start` | number, 0 or more | Where the bar starts on the axis, in `unit`. |
| `spans[].duration` | number, 0 or more | The bar's length, in `unit`. Written beside the bar exactly as given (`0.4 ms`, `1,234.5 ms`), never rounded. A very short or zero span is drawn at a small minimum width so it can be seen, and its written length stays true. |
| `spans[].parent` | a span name | Optional. The name of an earlier span: this span is indented under it. A parent that comes later, itself or a name no span has is refused. A child may start before or end after its parent: it is drawn as given. |
| `spans[].kind` | `normal`, `slow` or `error` | Optional, `normal` by default. `slow` draws the bar in the warning colour and `error` in the bad colour, and each also writes the word `slow` or `error` beside the name. |
| `compare` | object | Optional. A dashed bar of the total of another run, in the last row, to measure against. |
| `compare.label` | text, at most 24 characters | What it is, such as `Last week`. |
| `compare.total` | number, 0 or more | Its length in `unit`. The axis is long enough for it. |

Paths count from 0: `data.spans[2].parent: no span called "x"`. The axis ticks are round numbers chosen from the longest end.

The picture is drawn at one natural size and never scaled, so its text is 20 px or more. When the names, indents and bars do not fit the slot it is refused in words that say what to change (`data.spans: too many for this picture`, or `data.spans[i].name: ... is too wide for this picture`): use fewer spans, shorter names, fewer levels of parents, or a bigger slot.

__FIT__

## Sample

```json
{
  "kind": "trace",
  "slot": "image",
  "surface": "light",
  "data": {
    "unit": "ms",
    "spans": [
      { "name": "GET /stays/lisbon", "start": 0, "duration": 930 },
      { "name": "GetStay", "start": 18, "duration": 890, "parent": "GET /stays/lisbon" },
      { "name": "GetInventory", "start": 30, "duration": 74, "parent": "GetStay" },
      { "name": "GetRates", "start": 36, "duration": 858, "parent": "GetStay" },
      { "name": "GET rate:alfama", "start": 44, "duration": 6, "parent": "GetRates" },
      { "name": "POST /price", "start": 58, "duration": 802, "parent": "GetRates", "kind": "slow" },
      { "name": "SET rate:alfama", "start": 868, "duration": 8, "parent": "GetRates" },
      { "name": "Render card", "start": 898, "duration": 8, "parent": "GetStay" }
    ],
    "compare": { "label": "Last week", "total": 640 }
  }
}
```
