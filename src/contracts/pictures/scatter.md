# scatter

For "are two things related?": each dot is one item, placed by two numbers, with a straight trend line through them.

## Data

| Field | Type | Notes |
|---|---|---|
| `x`, `y` | text, at most 40 characters | The names of the two axes, unit included, such as `Hours to merge`. |
| `groups` | list of 1 to 3 `{ name, highlight, dots }` | `name` is at most 20 characters and no two are the same. `highlight` is optional, `true` or `false`, and only one group may be highlighted. `dots` is a list of `[x, y]`, two numbers from -1e12 to 1e12. 3 to 300 dots in all groups together. |
| `names` | list of 1 to 5 `{ group, dot, label }` | Optional. Writes a name beside a dot. `group` is a group's name, `dot` is its place in that group's list counted from 1, `label` is at most 24 characters. A dot has at most one name. |
| `trend` | `true` or `false` | Optional. Left out means `true`: one straight line of best fit through every dot, worked out by SlideWorks. Set `false` when every dot has the same x, or when a straight line doesn't describe the dots, such as a curve, or groups that run in different directions. One line can't show that groups rise at different rates, so the headline or caption must say it. |

Work out the numbers where the data is and send them as they are. The words SlideWorks writes in the picture, such as `Trend`, are English.

- A trend isn't proof of a cause. Say so in the headline or caption, and don't claim that x makes y change.
- Three groups is the most. Showing three is an exception to one highlight a picture: each group has its own shape, and only one may be highlighted.
- More than 300 dots is refused. Narrow the question, or use `box-plot` or `heatmap`. Don't send a sample of the dots: it isn't an answer to "too many".

## What fits

A name or a title that does not fit is never shrunk or cut: the picture is refused and says what to shorten or drop. Measured in the Studio template; a capital `W` is the widest letter.

| Slot | Axis names (`x`, `y`) | Three group names | Two group names | A label beside a dot in the middle of the plot |
|---|---|---|---|---|
| `image` | 40 characters, any letters | 20 characters, any letters | 20 characters, any letters | 24 characters, any letters |
| `image-points` | 40 of ordinary words, 30 capital `W` | 20 of ordinary words, 11 capital `W` | 20 characters, any letters | 24 characters, any letters |
| `image-right` | 40 of ordinary words, 27 capital `W` | 20 of ordinary words, 10 capital `W` | 20 characters, any letters | 24 of ordinary words, 23 capital `W` |
| `column` | 40 of ordinary words, 26 capital `W` | 19 of ordinary words, 9 capital `W` | 20 characters, any letters | 24 of ordinary words, 22 capital `W` |

- Up to 5 named dots. A name goes right, left, above or below its dot (above or below, it slides along to stay inside the plot), so names on dots that lie close together may find no place: at most four fit round one spot. Name the one or two that the headline is about.
- A name near the edge of the plot has fewer sides to take, so a long one there may be refused.
- With every dot at the same y, three or more named dots can be refused.
- The legend takes a second line before the picture is refused.
- A name is drawn over the dots behind it, so it can cover some. The legend still counts them. Name a dot with room around it when the others matter.

## Sample

```json
{
  "kind": "scatter",
  "slot": "image",
  "surface": "light",
  "data": {
    "x": "Lines changed",
    "y": "Hours to merge",
    "groups": [
      {
        "name": "Mobile app",
        "highlight": true,
        "dots": [[640, 58.2], [120, 16.4], [180, 19.8], [240, 21.5], [300, 24.9], [90, 14.2], [360, 27.1], [420, 31.6], [480, 29.4], [540, 34.8], [700, 38.2], [210, 8.6]]
      },
      {
        "name": "Web",
        "dots": [[40, 6.1], [70, 8.3], [110, 7.4], [160, 11.2], [200, 9.8], [260, 12.9], [330, 15.1], [390, 16.8], [510, 20.3], [620, 24.6], [1150, 44.7]]
      },
      {
        "name": "Services",
        "dots": [[55, 5.4], [95, 9.7], [140, 8.9], [150, 12.1], [230, 14.6], [310, 14.6], [350, 18.2], [450, 19.1], [560, 22.4], [680, 27.9], [760, 29.2]]
      }
    ],
    "names": [
      { "group": "Mobile app", "dot": 1, "label": "Offline mode" },
      { "group": "Web", "dot": 11, "label": "Search rewrite" }
    ],
    "trend": true
  }
}
```
