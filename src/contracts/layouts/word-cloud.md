Surface: light. Steps: none.

## word-cloud

Word cloud slide: a question the room answers on their phones with up to 3 words each, while the deck is live. Words that several people send grow bigger, and a word one typo from another counts with it. The words come from the live session, never from the slots. limit is an optional time limit for each round, 5 to 600 seconds.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `question` | text | yes | up to 120 chars |  |
| `turn` | `none` or `some` | no | default `none` | 'none' (the default) keeps every word level; 'some' turns about one word in three on its side |
| `limit` | whole number | no | 5 to 600 | A time limit in seconds: each round closes by itself when it runs out. Leave it out for none |
