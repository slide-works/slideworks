Surface: light. Steps: none.

## points

100 points slide: each person splits 100 points between 2 to 8 options on their phone while the deck is live. Use it to share out a budget or to weigh priorities, when how much matters and not only the order; use ranking for order alone. With voting 'quadratic' people buy votes instead, and the votes on one option cost their square. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `options` | list of text | yes | 2–8 items; each up to 60 chars | Each option needs its own text: two that match, ignoring case and spaces at the ends, are refused |
| `voting` | `points` or `quadratic` | no | default `points` | 'points' (the default) shares out 100 points in fives; 'quadratic' makes n votes on one option cost n x n of the 100 points |
