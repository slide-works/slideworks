Surface: light. Steps: none.

## open-text

Open-text slide: a question the room answers on their phones with one short answer each, shown as a wall while the deck is live. The answers come from the live session, never from the slots. limit is an optional time limit for each round, 5 to 600 seconds.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `limit` | whole number | no | 5 to 600 | A time limit in seconds: each round closes by itself when it runs out. Leave it out for none |
