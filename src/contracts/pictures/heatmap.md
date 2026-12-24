# heatmap

For a grid of values by two categories, to show where it is high or low.

## Data

| Field | Type | Notes |
|---|---|---|
| `x` | list of 2 to 24 text, each at most 10 characters | The column labels, left to right. |
| `y` | list of 2 to 10 text, each at most 20 characters | The row labels, top to bottom. |
| `values` | list of one row per `y`, each a list of one number or `null` per `x` | A row of the wrong length, empty or longer than 24 included, is refused: `data.values[2]: 5 values, but there are 6 x labels`. `null` is an empty cell, drawn as an outline. |
| `unit` | text, at most 8 characters | Optional. Written with the highest value in the line above the grid and in the words for a screen reader, never in a cell: a currency sign in front, a unit of letters after a space, any other unit tight behind. |
| `peak` | text, at most 40 characters | Optional. The label of the highest cell, such as `Busiest hour`. Without it the label is `Highest`. |

One colour is used, from the card colour (lowest) to the accent (highest), so only the shade tells the values apart. Shades that would make a number hard to read are skipped, and a higher value is never paler than a lower one. When the shades that can carry a number span too little (less than 2:1 from palest to strongest, as with a grey ink on a bright blue accent), every shade from 1.5:1 on the card up to the accent is used instead and no cell writes a number; the line above the grid still gives the highest. If even the accent is too close to the card, the picture is refused: `The heatmap can't be drawn on this look: its accent colour is too close to its card colour to tell shades apart. Choose a stronger accent or a lighter card.` All numbers are written by one rule, so there is one unit and one number of decimals for the whole grid: plain numbers with thousands separators (`8` beside `1,410`, never `0.008K`), K, M or B only when the highest is at least 10,000, 1 million or 1 billion and the lowest that is not 0 is at least a tenth of that unit, and the fewest decimals that keep three significant digits (`1,250.5` is written `1,251`, `12.5` stays `12.5`). The number in the line above is the same text plus the unit. Every cell writes its number (without the unit, which is in the line above) when all the numbers fit their cells at full size; when they do not, no cell writes its number except the highest one if that fits, and never only some of them. The highest cell has an outline in the ink colour and its number is written in the line above the grid, with its column and row (`Busiest slot: 97 visits, Sat, Evening`). When several cells share the highest value, the first in reading order (top row first, then left to right) is the one marked, and the words for a screen reader say how many share it. If every value is equal, every cell is drawn in the accent. If every cell is `null` the picture shows "No values". Every row, column, value and empty cell is also in words for a screen reader.

Labels are never rotated: with many columns only some x labels are written, always the first and the last; when the first or last is wider than its column, its outer edge lines up with the outer edge of that column. Row labels sit at the left beside their rows and take at most 40% of the width: a name breaks only between words (or at word edges in Japanese and Thai), onto at most two lines, and a word is never cut. The line above the grid must fit on one line.

## What fits

Measured with two-digit numbers and row names of 11 characters, 10 rows:

| Slot | Every number in its cell | One column more |
|---|---|---|
| `image` (1680 wide) | 24 columns | |
| `image-right` (856 wide) | up to 14 columns | 15: only the highest number in its cell |
| `image-points` (936 wide) | up to 16 columns | 17: only the highest number in its cell |
| `column` (820 wide) | up to 14 columns | 15: no number in a cell, only the line above the grid |

Up to 24 columns by 10 rows is drawn in every slot; wider grids than the table only lose the numbers in the cells.

Longer numbers need wider cells. Row names of up to 20 letters drawn as words fit every slot (`NORTH WEST WAREHOUSE`, 20 Japanese characters and `Subscriptions renewals` are drawn in all four, measured with two rows). A name that needs two lines needs a row at least 55 px tall, so with ten rows it is refused in `image`, `image-points` and `column` (nine rows fit; `image-right` takes ten); keep names to one short line when you use ten rows. A single word of 20 wide capitals or 20 emoji is wider than 40% of the width and is refused in `image-right`, `image-points` and `column`, and fits in `image`.

## Refusals

The picture is refused when a row name has a word wider than the room for row names (40% of the width), or when the cells would be under 12 px wide or a row would be too short for its name, or the line above the grid does not fit on one line. The words for the first name the word (quoted as written):

- `The heatmap doesn't fit this slot: the word "WWWWWWWWWWWWWWWWWWWW" is wider than the room for row names. Use a shorter word or a wider slot.`

The others use `The heatmap doesn't fit this slot: shorten the row names or the peak label, use fewer rows or columns, or put it in a wider slot.` (a long `peak` label with a long row name and a large number is the usual cause of the line above the grid not fitting).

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
