Surface: light. Steps: none.

## guess

Guess the number slide: each person types one whole number from lowest to highest on their phone while the deck is live. Use it for an estimate the room can be surprised by; use poll to pick between a few answers. The real number, if there is one, goes in poll.answer and never in the slots: everyone who can open the deck can read the slots. Settings (when results show, when it opens, a time limit in seconds) also go on add_slide's poll object, or later with update_poll.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `lowest` | whole number | yes | 0 to 1,000,000,000 | The lowest number a person can guess |
| `highest` | whole number | yes | 0 to 1,000,000,000 | The highest number a person can guess; above lowest |
