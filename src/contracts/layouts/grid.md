Surface: light. Steps: none.

## grid

2x2 grid slide: each person places 1 to 8 ideas on two axes, on their phone, while the deck is live. Use it to sort ideas by two things at once, such as value against effort; use scales to rate them on one thing and ranking to put them in order. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `items` | list of text | yes | 1–8 items; each up to 60 chars | Each idea needs its own text: two that match, ignoring case and spaces at the ends, are refused |
| `x` | list of text | yes | 2–2 items; each up to 24 chars | The labels of the axis across: exactly two, the low end (left) first, such as ['Low effort', 'High effort'] |
| `y` | list of text | yes | 2–2 items; each up to 24 chars | The labels of the axis up: exactly two, the low end (bottom) first, such as ['Low value', 'High value'] |
