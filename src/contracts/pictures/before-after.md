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

A row is at most 120 px tall: with one to four rows in the 580 px slots the block of header and rows is that tall and centred in the slot, not stretched to fill it. The before dot is a ring 31 px across and the after dot a disc of 20 px that sits inside the ring's 21 px hole, so two equal values still show both; the legend at the top uses the same two marks at the same sizes.

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. Measured in real renders, with `unit` `min`, headings `Before` and `After` and ordinary letters:

| Slot | 1, 3, 5 or 8 rows with names of 14, 22 and 28 characters | 8 rows of 28 capital `W` | Headings of 16 capital `W` and a unit of 8 `W` |
|---|---|---|---|
| `image` | drawn | drawn | drawn |
| `image-points` | drawn | drawn | refused |
| `image-right` | drawn | drawn | refused |
| `column` | drawn | drawn | refused |

Five rows with `visits` as the unit, values from 1,240,000 to 2,830,000 and headings `Last year 2025` and `This year 2026` (14 characters each) were drawn in every slot, the numbers written in M. Long names wrap onto more lines inside their row, so the names rarely refuse a picture; the two headings and the unit are what does, because they share one line over the dots. The refusal is the sentence above, quoted whole: `Rendering failed: The before-after picture doesn't fit this slot: shorten the row names, the numbers or the two headings, use fewer rows, or put it in a wider slot.` Headings of up to 14 ordinary characters with a unit of up to 6 were drawn everywhere; beyond that, in a slot other than `image`, write them shorter.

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
