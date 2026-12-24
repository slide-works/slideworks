# line

For a metric over time: one to four lines, with the one that matters in the accent and the others pale behind it.

## Data

| Field     | Type                                              | Notes                                                                                                                                                                                                                                                                                                                                                    |
| --------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x`       | list of 2 to 24 texts, at most 12 characters each | The points along the bottom, such as months. With many, some are skipped and none is turned.                                                                                                                                                                                                                                                             |
| `series`  | list of 1 to 4 `{ name, values, highlight? }`     | `name` is at most 24 characters. `values` has one number per `x`. At most one series has `highlight: true`; with none the first is the one that matters. Names sit at the line ends, and the last value of the highlighted line is written out.                                                                                                          |
| `compare` | `{ name, values }`                                | Optional. A thin dotted grey line to compare to, such as a plan or last year. `values` has one number per `x`.                                                                                                                                                                                                                                           |
| `unit`    | text, at most 8 characters                        | Optional. Written with every number as the chart layouts write it: a currency sign (`$ € £ ¥ ฿`) in front, a unit of letters after a space (`12.35M visits`), any other unit (`%`, `°C`) tight behind (`71%`).                                                                                                                                           |
| `marker`  | `{ at, label }`                                   | Optional. A thin vertical line at one `x` with a note of at most 24 characters over it, such as a launch. `at` must occur in `x` exactly once: a label that is not there is refused with `data.marker.at: must be one of the x labels`, one that is there twice with `data.marker.at: is more than one of the x labels, so the marker has no one place`. |

Values may be negative or equal. Numbers follow the chart layouts' scale rules (`slides/charts/scale.ts`): the axis and the last value of the highlighted line share one unit, `K`, `M` or `B`, when the largest tick is at least 1,000 of it (so 1,234,567 is written `1.235M` and the ticks `0`, `0.5M`, `1M`); the value keeps at most 4 significant digits and never fewer decimals than the axis step needs; a minus is written as a real minus sign (`−12`). Then the unit goes where its kind says (see `unit`): `$1.2M`, `฿1.2M`, `71%`, `12.35M visits`. Write the data in plain numbers (`1234567`), never as `1.2M` text.

The line ends are labelled with the highlighted line's value and every name, kept apart; a name wider than its room goes onto more lines, broken at spaces. When the data does not fit the picture is refused with `Rendering failed: ...` or `Too much for this picture: "<the text>" doesn't fit. Use fewer or shorter entries, or a larger slot.`

## What fits

The slots and their sizes: `image` 1680 x 580, `image-points` 936 x 580, `image-right` 856 x 840, `column` 820 x 620. The picture is drawn at its slot's size and never scaled, so its text is 20 px or more. Measured in real renders with ordinary letters (names such as `Northwind coastal`), one series highlighted:

| Slot           | x labels written for 24 `x` of 3 / 6 / 12 characters | 4 series and a `compare`, names of 8 to 24 characters | `marker.label` of 24 characters, `unit` `visits`, values around 12 M |
| -------------- | ---------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| `image`        | 12 / 12 / 6                                          | drawn                                                 | drawn                                                                |
| `image-points` | 8 / 5 / 3                                            | drawn                                                 | drawn                                                                |
| `image-right`  | 8 / 5 / 3                                            | drawn                                                 | drawn                                                                |
| `column`       | 6 / 4 / 3                                            | drawn                                                 | drawn                                                                |

Every `x` is drawn as a point; only some of the labels are written, always the first and the last, none turned and none over another, so many long labels cost labels, not a refusal. With 12 `x` of 3 characters, 12 labels are written in `image` and 6 in the other three slots. A name of 20 or 24 characters with 5 labels at the line ends took the column and image-right slots down to 4 written x labels, and was still drawn.

What is refused, measured with names and a unit made of capital `W`, the widest letters: a 24-character name among 5 line ends in `column` (`Too much for this picture: "WWWWWWWWWWW" doesn't fit. Use fewer or shorter entries, or a larger slot.`), and a 24-character `W` marker note with a 14.59B value and a unit of 8 `W` in `image-points`, `image-right` and `column` (`Too much for this picture: "14.59B WWWWWWWW" doesn't fit. ...`). Also refused: names that stack taller than the plot, such as 5 end labels (4 series and a `compare`) of capital `W` names of 14 characters or more at `image-points`, where each name takes two lines (`Rendering failed: the 5 names at the line ends do not fit this picture's height (they need 478 px, it has 448 px). Use shorter series names (a name that is too wide takes two lines), fewer series or a larger slot`); 13 characters were drawn, the names taking up to half the picture's width before they wrap. Ordinary names of 24 characters are always safe with up to 4 series and a comparison.

## Sample

```json
{
    "kind": "line",
    "slot": "image",
    "surface": "light",
    "data": {
        "x": ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        "series": [
            {
                "name": "Migrated",
                "values": [12, 19, 31, 44, 58, 71],
                "highlight": true
            },
            { "name": "Pilot teams", "values": [10, 14, 20, 26, 31, 35] }
        ],
        "compare": { "name": "Plan", "values": [15, 28, 41, 54, 67, 80] },
        "unit": "%",
        "marker": { "at": "Oct", "label": "New tooling" }
    }
}
```
