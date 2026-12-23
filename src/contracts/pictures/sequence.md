# sequence

For who calls whom, in order, over time: actors across the top with a lifeline each, and one arrow per message, top to bottom in the order given.

## Data

| Field | Type | Notes |
|---|---|---|
| `actors` | list of 2 to 6 | The lifelines, left to right in the order given. |
| `actors[].id` | text, at most 20 characters | Unique among actors. A message names it in `from` and `to`. |
| `actors[].label` | text, at most 20 characters | The name in the box at the top. |
| `actors[].icon` | an icon name | Optional. Drawn in a tile in the box. One of the names listed under Icons below. |
| `messages` | list of 1 to 12 | The arrows, top to bottom. |
| `messages[].from` | an actor id | The actor the message leaves. |
| `messages[].to` | an actor id | The actor the arrowhead points at. The same actor as `from` draws a loop back to itself. |
| `messages[].text` | text, at most 40 characters | Written above the arrow, in the gap between two lifelines, never on a line. |
| `messages[].kind` | `call`, `reply` or `async` | Optional, `call` by default. A `call` is a solid line with a filled head, a `reply` is dashed, an `async` message has an open head. |
| `messages[].highlight` | true or false | Optional. Draws the arrow and its text in the accent: use it for the one or two messages to look at. |

An unknown actor is refused: `data.messages[3].to: no actor called "x"`. Paths count from 0.

The picture is drawn at one natural size and never scaled, so its text is 20 px or more. When the actors and texts do not fit the slot it is refused in words that say what to change (`data.actors: too wide for this picture`, `data.messages: too wide for this picture` or `data.messages: too many for this picture`): use fewer actors, shorter names or texts, or a bigger slot.

__FIT__

## Icons

The names `actors[].icon` accepts. They are the icons of the slides' own set, so they match the rest of the deck.

<!-- icons -->
`bolt` `book` `bulb` `calendar` `chart` `chat` `check` `check-circle` `clock` `cloud` `code` `coins` `cycle` `database` `document` `eye` `factory` `flag` `folder` `gauge` `gear` `globe` `handshake` `heart` `key` `layers` `link` `list` `lock` `mail` `map-pin` `people` `person` `phone` `puzzle` `robot` `rocket` `scale` `search` `shield` `star` `target` `terminal` `ticket` `trophy` `warning` `wrench` `x-circle`
<!-- /icons -->

## Sample

```json
{
  "kind": "sequence",
  "slot": "image",
  "surface": "light",
  "data": {
    "actors": [
      { "id": "web", "label": "Web app", "icon": "terminal" },
      { "id": "bff", "label": "BFF", "icon": "layers" },
      { "id": "rates", "label": "Rates", "icon": "ticket" },
      { "id": "redis", "label": "Redis", "icon": "bolt" },
      { "id": "supplier", "label": "Supplier API", "icon": "globe" }
    ],
    "messages": [
      { "from": "web", "to": "bff", "text": "Get rates for 3 nights" },
      { "from": "bff", "to": "rates", "text": "GetRates()" },
      { "from": "rates", "to": "redis", "text": "Read the price" },
      { "from": "redis", "to": "rates", "text": "Nothing cached", "kind": "reply" },
      { "from": "rates", "to": "supplier", "text": "Ask for a live price", "highlight": true },
      { "from": "supplier", "to": "rates", "text": "Price, after 900 ms", "kind": "reply" },
      { "from": "rates", "to": "redis", "text": "Keep it for 5 minutes", "kind": "async" },
      { "from": "rates", "to": "bff", "text": "Price and expiry", "kind": "reply" },
      { "from": "bff", "to": "web", "text": "Ready to show", "kind": "reply" }
    ]
  }
}
```
