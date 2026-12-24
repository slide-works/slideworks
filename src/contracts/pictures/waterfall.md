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

The first column (`start`) is drawn in a pale accent, the last (`end`) in the full accent, and each change hangs between the running totals: thin lines join every column to the next at the running total. A change that goes the `better` way is drawn in the good colour, the other in the bad colour; a change of 0 is drawn as a thin grey mark and written `0`. Colour never carries the meaning alone: every change is written with its sign (`+140`, `−520`, a real minus sign), usually above a rise and below a fall; when that place would touch a name, another number, a column or a line, the label goes to the other side of its column, and if neither side is clear the picture is refused.

All the numbers are written in one unit with one number of decimals, so they add up as written: each change is the difference of the two totals as written. Large numbers are written with K, M or B (`2.48M`), and when a change is small beside them more decimals are used (`+0.00014M`). If the chain goes below zero the base line stays at zero, the columns hang below it, and the labels keep clear of it.

Names are written under the columns, never rotated. A name breaks only between words, onto at most two lines, and never inside a word of letters; text written without spaces (Japanese, Thai) breaks at word edges. There are at least 20 px between the names of neighbouring columns and between two numbers on one line. Every column, change and total is also in words for a screen reader.

## What fits

The longest word decides, not the length of the name: a word is never cut, so a column must be wide enough for its longest word with 20 px to spare. The columns are the steps plus two. Measured with real words (every name one word of that length) and numbers of three or four digits with a unit of two letters, the most steps that are drawn with nothing refused:

| Slot | Longest word 6 letters | 8 letters | 9 letters | 12 letters |
|---|---|---|---|---|
| `image` (1680 wide) | 8 steps | 8 steps | 8 steps | 8 steps |
| `image-points` (936 wide) | 7 steps | 5 steps | 5 steps | 4 steps |
| `image-right` (856 wide) | 6 steps | 4 steps | 4 steps | 3 steps |
| `column` (820 wide) | 6 steps | 4 steps | 4 steps | 3 steps |

Names of several short words fit more: `Old scripts removed` wraps onto two lines and only its longest word, `scripts` or `removed`, counts. Thai and Japanese names break at word edges. Write short words, and use the `image` slot for eight steps.

## Refusals

A waterfall that cannot be laid out readably is refused, and the words say which text has no room. These are the three refusals, quoted exactly (the word, name or number is the one that did not fit, and the steps count is the most that fits this slot for that word):

- `The waterfall doesn't fit this slot: the word "Checkout" is wider than its column. Use fewer steps (4 or fewer here), a shorter word or a wider slot.` A single word is wider than its column. The `(4 or fewer here)` part is left out when no number of steps would help.
- `The waterfall doesn't fit this slot: the name "WWWW WWWW WWWW WWWW" needs more than two lines. Use fewer steps, a shorter name or a wider slot.` The words of a name need more than two lines (this one is twenty wide capitals in `column`).
- `The waterfall doesn't fit this slot: the number "1,260 visits" has no room. Use a shorter unit or fewer steps, or put it in a wider slot.` A written number would touch a name, another number (within 20 px), a column or a line on both sides of its column. A shorter `unit` (`ms` instead of `visits`; the example is seven one-letter steps from 2,480 visits in `image-right`) is the quickest help.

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
