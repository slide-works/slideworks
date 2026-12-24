# architecture

For boxes and arrows that show how a system fits together: cards placed by a layout engine, joined by labelled arrows, optionally gathered in groups.

## Data

| Field | Type | Notes |
|---|---|---|
| `direction` | `right` or `down` | Optional, `right` by default. The way the arrows mostly run. |
| `groups` | list of 1 to 4 | Optional. A frame drawn around some boxes, with its title. |
| `groups[].id` | text, at most 20 characters | Unique among groups. A box names it in `group`. |
| `groups[].label` | text, at most 24 characters | The frame's title. |
| `nodes` | list of 2 to 12 | The boxes. |
| `nodes[].id` | text, at most 20 characters | Unique among boxes. May be the id of a group. |
| `nodes[].label` | text, at most 24 characters | The box's name, in the large type. |
| `nodes[].detail` | text, at most 32 characters | Optional. A second line under the name. |
| `nodes[].icon` | an icon name | Optional. Drawn in a tile at the box's left. One of the names listed under Icons below. |
| `nodes[].group` | a group id | Optional. The box is drawn inside that group. |
| `nodes[].tone` | `normal`, `accent` or `quiet` | Optional, `normal` by default. `accent` fills the box with the accent: use it for the one box to look at. `quiet` draws a dashed, muted box for something that is only context. |
| `edges` | list of 1 to 16 | The arrows. Two arrows may join the same pair, and a cycle is allowed. |
| `edges[].from` | a box id | The box the arrow leaves. |
| `edges[].to` | a box id | The box the arrow points to. Not the same box as `from`. |
| `edges[].label` | text, at most 20 characters | Optional. Drawn on the arrow, never on a box. |
| `edges[].dashed` | true or false | Optional. A dotted arrow, for something that only sometimes happens. |

Every group holds at least 2 boxes: a frame around one box, or around none, is refused. A box that no arrow touches is drawn on its own.

The diagram is laid out as large as it can be, never larger than natural size, and centred. A diagram that needs to be drawn smaller than its slot allows would put its small text under 20 px, and is refused: use fewer boxes, shorter labels or no `detail`, or put it in a wider slot.

How much fits depends on how many boxes sit in a row (a column when the direction is `down`), not on the total. For a typical box, an icon and a name of about 9 characters, joined by arrows with a label of about 7 characters, about 4 boxes in a row fit the `image` slot going `right`, and 3 going `down`; `image-right` takes about 4 going `down`. Boxes without icons and with short names are narrower, so a row of 5 may fit; wide names, icons and `detail` lower the number. Boxes that sit side by side in a row cost nothing in the other direction, so a wide graph of 8 boxes in 3 rows fits where a chain of 8 does not.

A box with many arrows on one side grows to give each arrow end 22 px. Two arrows between the same pair, one each way, are drawn as two lines with their own labels. When no free place is left for an arrow's label, the picture is refused with `data.edges[i].label: no room for "...": shorten it, or drop a label between "A" and "B"`: shorten that label or drop one of the labels between those two boxes.

A group's title is drawn along the top of its frame, moved along it to a stretch no arrow crosses; when every stretch is crossed it goes to the bottom edge.

## Icons

The names `nodes[].icon` accepts. They are the icons of the slides' own set, so they match the rest of the deck.

<!-- icons -->
`bolt` `book` `bulb` `calendar` `chart` `chat` `check` `check-circle` `clock` `cloud` `code` `coins` `cycle` `database` `document` `eye` `factory` `flag` `folder` `gauge` `gear` `globe` `handshake` `heart` `key` `layers` `link` `list` `lock` `mail` `map-pin` `people` `person` `phone` `puzzle` `robot` `rocket` `scale` `search` `shield` `star` `target` `terminal` `ticket` `trophy` `warning` `wrench` `x-circle`
<!-- /icons -->

## Sample

```json
{
  "kind": "architecture",
  "slot": "image",
  "surface": "light",
  "data": {
    "direction": "right",
    "nodes": [
      { "id": "web", "label": "Web app", "detail": "Next.js", "icon": "terminal" },
      { "id": "bff", "label": "BFF", "detail": "One per product", "icon": "layers" },
      { "id": "rates", "label": "Rates", "detail": "The new service", "icon": "ticket", "tone": "accent" },
      { "id": "cache", "label": "Redis", "detail": "5 minute TTL", "icon": "bolt" },
      { "id": "supplier", "label": "Supplier API", "detail": "About 900 ms", "icon": "globe" }
    ],
    "edges": [
      { "from": "web", "to": "bff", "label": "GraphQL" },
      { "from": "bff", "to": "rates", "label": "gRPC" },
      { "from": "rates", "to": "cache", "label": "read first" },
      { "from": "rates", "to": "supplier", "label": "on a miss", "dashed": true }
    ]
  }
}
```
