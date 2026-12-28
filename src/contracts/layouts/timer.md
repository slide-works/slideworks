Surface: dark. Steps: none.

## timer

A slide that is only a clock (dark), for group work and breaks: a headline, large digits, a bar that empties and one line. Set its length with `timer`, such as {"minutes": 5}. The headline is the label people see on their phones, and `done` replaces `instruction` at zero.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `headline` | text | yes | up to 24 chars | Set at 60 px; the label people see on their phones |
| `instruction` | text | no | up to 90 chars | One line under the clock: about 75 characters of prose fit |
| `done` | text | no | up to 90 chars | One line that replaces the instruction at zero; left out, the instruction stays |
