# waterfall

For a number that moves in steps, to show what added to it and what took away.

## Data

| Field | Type | Notes |
|---|---|---|
| `start` | object: `label` (text, at most 20 characters), `value` (number) | The first column and its value. |
| `steps` | list of 1 to 8 objects: `label` (text, at most 20 characters), `change` (number) | One column per step, left to right. A change is the number added (positive) or taken away (negative); 0 is allowed. |
| `end` | object: `label` (text, at most 20 characters) | The last column. Its value is worked out from the start and the changes, so a `value` here is refused: `data.end.value: unknown field`. |
| `unit` | text, at most 8 characters | Optional. Written with the start and end values only: a currency sign in front, a unit of letters after a space, any other unit tight behind. |
| `better` | `up` or `down` | Which way is good. A change that goes that way is drawn in the good colour, the other in the bad colour. |

The first column (`start`) is drawn in a pale accent, the last (`end`) in the full accent, and each change hangs between the running totals: thin lines join every column to the next at the running total. A change that goes the `better` way is drawn in the good colour, the other in the bad colour; a change of 0 is drawn as a thin grey mark and written `0`. Colour never carries the meaning alone: every change is written with its sign (`+140`, `−520`, a real minus sign) above a rise and below a fall.

All the numbers are written in one unit with one number of decimals, so they add up as written: each change is the difference of the two totals as written. Large numbers are written with K, M or B (`2.48M`), and when a change is small beside them more decimals are used (`+0.00014M`). If the chain goes below zero the base line stays at zero, the columns hang below it, and the labels keep clear of it.

Names are written under the columns, wrapped to at most two lines, never rotated. Every column, change and total is also in words for a screen reader.

## What fits

Names are wrapped inside their column, so the number of columns (steps plus two) and the length of the names decide. Measured with names of ordinary words and numbers of three or four digits:

| Slot | Names of 20 characters | Shorter names |
|---|---|---|
| `image` (1680 wide) | 8 steps | 8 steps |
| `image-right` (856 wide) | up to 3 steps | 8 steps of 6 characters, 6 steps of 10, 4 steps of 14 |
| `image-points` (936 wide) | up to 4 steps | 8 steps of 8 characters, 6 steps of 10 |
| `column` (820 wide) | up to 3 steps | 8 steps of 6 characters, 6 steps of 10, 4 steps of 14 |

In `image` with 10 columns, long German compounds and Thai names fit; Japanese names of 14 characters or more and 20 wide capitals do not. Write names of up to 12 characters when you can.

## Refusals

A waterfall that cannot be laid out readably is refused, with the words "shorten the names, use fewer steps, or put it in a wider slot". This happens when a name needs more than two lines in its column, or when a number written above or below a column would touch a name, another number, a column or a line.

```json
{
  "kind": "waterfall",
  "slot": "image",
  "surface": "light",
  "data": {
    "start": { "label": "January", "value": 2480 },
    "steps": [
      { "label": "Smaller images", "change": -520 },
      { "label": "Edge cache", "change": -610 },
      { "label": "Old scripts removed", "change": -390 },
      { "label": "Consent banner", "change": 140 },
      { "label": "Batched queries", "change": -280 }
    ],
    "end": { "label": "December" },
    "unit": "ms",
    "better": "down"
  }
}
```
