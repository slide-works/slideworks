# heatmap

For a grid of values by two categories, to show where it is high or low.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 24 text, each at most 10 characters | The column labels, left to right. |
| `y` | list of 2 to 10 text, each at most 20 characters | The row labels, top to bottom. |
| `values` | list of one row per `y`, each a list of one number or `null` per `x` | A row of the wrong length is refused: `data.values[2]: 5 values, but there are 6 x labels`. `null` is an empty cell, drawn as an outline. |
| `unit` | text, at most 8 characters | Optional. Written with the highest value as on the chart layout: a currency sign in front, a unit of letters after a space, any other unit tight behind; K, M and B are used for large numbers. |
| `peak` | text, at most 40 characters | Optional. The label of the highest cell, such as `Busiest hour`. Without it the label is `Highest`. |

One colour is used, from the card colour (lowest) to the accent (highest), so only the shade tells the values apart. Shades that would make a number hard to read are skipped, and a higher value is never paler than a lower one. Every cell writes its number (without the unit, which is in the line above) when all the numbers fit their cells at full size; when they do not, no cell writes its number except the highest one if that fits, and never only some of them. The highest cell has an outline in the ink colour and its number is written in the line above the grid, with its column and row (`Busiest slot: 97 visits, Sat, Evening`). When several cells share the highest value, the first in reading order (top row first, then left to right) is the one marked, and the words for a screen reader say how many share it. If every value is equal, every cell is drawn in the accent. If every cell is `null` the picture shows "No values". Every row, column, value and empty cell is also in words for a screen reader.

Labels are never rotated: with many columns only some x labels are written, always the first and the last. Row labels sit on one line at the left and take at most 40% of the width; the line above the grid must fit on one line.

## What fits

Measured with two-digit numbers and row names of 11 characters, 10 rows:

| Slot | Every number in its cell | One column more |
|---|---|---|
| `image` (1680 wide) | 24 columns | |
| `image-right` (856 wide) | up to 14 columns | 15: only the highest number in its cell |
| `image-points` (936 wide) | up to 16 columns | 17: only the highest number in its cell |
| `column` (820 wide) | up to 14 columns | 15: no number in a cell, only the line above the grid |

Up to 24 columns by 10 rows is drawn in every slot; wider grids than the table only lose the numbers in the cells.

Longer numbers (`1,250.5`) need wider cells. Row names of up to 20 letters fit every slot, but very wide capitals (twenty `W`) in `column` take more than 40% of the width and are refused.

## Refusals

The picture is refused, with the words "shorten the row names or the peak label, use fewer rows or columns, or put it in a wider slot", when the row labels are wider than 40% of the slot, the cells would be under 12 px wide, or the line above the grid does not fit on one line (a long `peak` label with a long row name and a large number).

## Sample

```json
{
  "kind": "heatmap",
  "slot": "image",
  "surface": "light",
  "data": {
    "x": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    "y": ["Morning", "Noon", "Afternoon", "Evening"],
    "unit": "visits",
    "peak": "Busiest slot",
    "values": [
      [42, 48, 51, 49, 40, 12, 8],
      [88, 92, 95, 90, 84, 30, 22],
      [70, 74, 79, 77, 69, 41, 35],
      [30, 33, 36, 35, 61, 97, null]
    ]
  }
}
```
