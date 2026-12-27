Surface: dark. Steps: one per question, one per `leaderboard` that is true, and 4 for the winners.

## quiz

Quiz slide: 1 to 20 questions on one slide, which the room answers on their phones for points while the deck is live, with a leaderboard and winners. Use it to test what people know or remember; use poll to ask what they think. Each question is a pick of 2 to 4 options or a true-false. The correct answers are never slots: they go in quiz.correct on add_slide, with the scoring, time limit and opening, or later on update_slide. Everyone who can open the deck can read the slots, so they can read the questions before the quiz.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `title` | text | yes | up to 120 chars |  |
| `questions` | list of object | yes | 1–20 items |  |
| `questions[].question` | text | yes | up to 120 chars |  |
| `questions[].kind` | `pick` or `true-false` | no | default `pick` |  |
| `questions[].options` | list of text | no | 2–4 items; each up to 60 chars | For a pick question: 2 to 4 answers, no two the same ignoring case and spaces at the ends. Leave out for true-false, whose answers are True (1) and False (2) |
| `questions[].leaderboard` | true or false | no |  | true shows the leaderboard after this question; not on the last one, which the winners follow |
