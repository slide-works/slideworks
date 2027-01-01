Surface: dark. Steps: 1 for the spin.

## wheel

A wheel that picks one name or topic at random in front of the room (dark): a headline beside the wheel and 2 to 50 entries. The first Next spins it and the second moves on.

| Slot | Kind | Required | Limits | Notes |
|---|---|---|---|---|
| `headline` | text | yes | up to 50 chars | Two lines at most, beside the wheel |
| `entries` | list of text | yes | 2–50 items; each up to 40 chars | The names or topics on the wheel; the same one may be there twice |
| `after` | `remove` or `keep` | no | default `remove` | What happens to an entry after it is picked: 'remove' (the default) takes it off at the next spin, 'keep' leaves it on |
