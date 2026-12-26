Surface: light. Steps: none.

## ranking

Ranking slide: the room puts 3 to 8 items in order on their phones while the deck is live. Use it when the order of all the items matters, or to find one winner the most people can live with; use poll for a quick pick and points to show how much more one matters than another. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `items` | list of text | yes | 3–8 items; each up to 60 chars | Each item needs its own text: two that match, ignoring case and spaces at the ends, are refused |
| `find` | `order` or `winner` | no | default `order` | 'order' (the default) shows the items by average place; 'winner' counts in run-off rounds until one item has more than half |
