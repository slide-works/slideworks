Surface: light. Steps: none.

## scales

Scales slide: the room rates each of 1 to 8 statements on one scale, on their phones, while the deck is live. Use it to see how strongly people agree with several statements, or how they score several things; use poll to pick between options and ranking to put them in order. The scale runs from min to max, 3 to 10 steps. Settings (when results show, when it opens, a time limit in seconds) go on add_slide's poll object, or later with update_poll. They are never slots.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `statements` | list of text | yes | 1–8 items; each up to 80 chars | Each statement needs its own text: two that match, ignoring case and spaces at the ends, are refused |
| `min` | whole number | no | 0 to 1 | The lowest score; default 1 |
| `max` | whole number | no | 2 to 10 | The highest score; default 5. max - min + 1 is the number of steps, 3 to 10 |
| `minLabel` | text | no | up to 24 chars | What the lowest score means, such as 'Disagree' |
| `maxLabel` | text | no | up to 24 chars | What the highest score means, such as 'Agree' |
