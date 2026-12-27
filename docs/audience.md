# The audience

How guests join a live talk from their phones, answer polls and other questions, ask questions and react.

## Joining

- Every deck has a standing six-digit join code. **Go live** (the live chip in the player) opens a session behind it, and **End** closes it. Guests who arrive before Go live wait in a lobby.
- A guest opens `/join` and types the code, or scans the QR code, which opens `/j/<code>`. There is no name and no account. The phone mirrors the slide on screen, with no notes, timer or other slides sent to it.
- The `join` layout shows the code, the QR code and, if the layout allows it, how many have joined. A deck setting puts a small QR code and the code on every slide while live.
- The joined count, on the live chip and the `join` layout, counts each guest who joined the session once. It doesn't drop when a guest's phone locks or switches app, which closes the connection. A response rate still divides by the guests connected now.
- Set `SLIDEWORKS_JOIN_URL` for a short join domain such as `https://slideworks.live`. See [`self-hosting.md`](self-hosting.md#live-audience-join) for DNS, TLS and what the proxy must keep.
- Peak joined per session and the median time from the join slide to each join are SW-5's Measures, two queries in [`measures.md`](measures.md).

## Live polls

- A poll is a slide with the `poll` layout: a question of up to 120 characters and 2 to 8 options of up to 60 characters each, every option with its own text. An agent adds one with `add_slide`. The other settings are not slots: how many picks (one, or up to a number), when the counts show (live; after the poll closes; or after the guest has answered, which shows each guest the counts on their own phone once they have answered, and the room only when the presenter reveals them or the poll closes), the correct answer and whether it opens when the presenter reaches the slide or by hand. An agent sets them with `update_poll`.
- A poll can have a [time limit](#time-limits).
- While the deck is live, a poll that opens on arrival opens when the presenter reaches its slide. A poll set to open by hand waits for Open. Either kind closes when the presenter moves to another slide. Coming back to a poll that opens on arrival reopens its round, with the answers it already had, so a poll is open whenever the presenter is on it; Close pressed on the slide holds until the presenter leaves. A phone that joined keeps showing the slide, and the poll card, with the question and the options, takes the place of the waiting card below it. A guest answers with a tap. Pick several has a Send button. A guest can change an answer while the poll is open, and each answer counts once. If the network drops as an answer is sent, the phone keeps it and sends it by itself while the round is still open, and it never replaces a newer answer given in the meantime.
- The presenter window has a poll panel and the phone remote has a poll strip. Both open and close the poll, reveal the counts, show the correct answer and start a new round, and earlier rounds are kept. In the presenter window the keys are `P` (open or close), `R` (reveal) and `A` (show answer). New round has no key.
- Only a person who can present the deck can run a poll, and the server checks it on every call. An agent with edit access can open and close a poll on a live deck (`open_poll`, `close_poll`) and read its results (`get_poll_results`), but can't reveal, show the answer or start a new round.
- Counts a guest may not see are never sent to that guest, and nobody can list who picked what: results are totals only.
- A guest can send 30 answers a minute. The server publishes new counts at most twice a second for each deck.
- The response rate of each closed round (the guests who answered, out of the guests who had joined when it closed) is SW-6's Measure, a query in [`measures.md`](measures.md). The 1,000-voter load run is in [`load.md`](load.md).

## Time limits

A poll, a question, a word cloud or an open question can have a time limit of 5 to 600 seconds. Without a limit, nothing below happens.

An agent sets the limit: `poll.limit` on `add_slide` and `add_slides`, or `limit` on `update_poll`, where 0 removes it. On a word-cloud or open-text slide it is the `limit` slot. A change made while a round is open counts from the next opening.

Each round that opens, or reopens, gets the full time:

- The big screen shows the seconds left in a ring, which changes colour at five seconds.
- A guest's card shows the seconds and a bar that empties.
- The presenter window and the phone remote show the time left and have **Add 10 seconds**. It adds to the open round only, and is refused once the time has run out. Agents can't add time.

The round closes about half a second after zero, as if the presenter had pressed Close. A presenter can still close it sooner.

An answer is late when it reaches the server after the time ran out. The server's clock decides, not the phone's. A late answer isn't counted, and the guest's phone says "Your answer arrived after time ran out, so it doesn't count." An answer that arrived in time counts even if it is saved just after zero. A poll or a question freezes its totals when it closes, so if a busy server still hasn't saved an answer half a second after zero, that answer is refused. A word cloud or open question stores it.

If a phone is offline when its guest answers a poll or a question, it sends the answer once it is back, and the server decides whether it was in time. On a word cloud or open question, text that hasn't been sent when time runs out stays in the box, and the card says it wasn't sent.

## Question types

Six more layouts ask the room something on their phones: `scales`, `ranking`, `points`, `grid`, `guess` and `pin`. Here they are called questions. A question runs the way a poll does, with rounds, the presenter's Open, Close, Reveal and New round, the `P` and `R` keys, the three results settings (`live`, `afterAnswer`, `afterClose`; `scales`, `ranking` and `points` start on `live`, the other three on `afterClose`), opening on arrival or by hand, the limit of 30 answers a minute and totals only. Every template allows the six layouts.

| Layout | Slots, besides `question` (up to 120 characters) | What a guest does |
|---|---|---|
| `scales` | 1 to 8 `statements` of up to 80 characters. `min` (0 or 1, default 1) and `max` (up to 10, default 5) give 3 to 10 steps. `minLabel` and `maxLabel`, up to 24 characters each, name the ends | Taps a score for every statement |
| `ranking` | 3 to 8 `items` of up to 60 characters. `find` is `order` (default) or `winner` | Taps the items in order, first choice first. The last one fills itself in. Tapping a ranked item takes it out and the items after it move up, except that once all are ranked, tapping the one in last place does nothing |
| `points` | 2 to 8 `options` of up to 60 characters. `voting` is `points` (default) or `quadratic` | With `points`, shares out exactly 100 points in fives. With `quadratic`, buys votes (see below) |
| `grid` | 1 to 8 `items` (ideas) of up to 60 characters. `x` and `y` are two labels each, up to 24 characters, the low end first: left then right, bottom then top | Places each idea on the grid, one at a time, and can go back to any of them |
| `guess` | `lowest` and `highest`, whole numbers from 0 to 1,000,000,000 | Types one whole number in that range |
| `pin` | `image`, a picture `{image, alt}`, required | Taps the picture to drop one pin, and can drag it |

The items, statements or options in a list must differ from each other. On a grid and a pin, a guest can also use two sliders in place of the pad or picture. A guest taps **Send answer** once the input is complete, and can tap **Change my answer** while the question is open.

### What the room sees

The big screen shows:

- For scales, each statement with its average and a curve of how people answered.
- For a ranking, the items by average place, best first. With `find` set to `winner`, it shows the run-off instead, one column per count, and marks the items that go out, lead and win. The footer says when a tie was settled.
- For 100 points, the options with the most first, by average points per person, or by total votes in quadratic voting.
- For a grid, each idea as a numbered disc at its average place, with a faint dot for where each guest put it.
- For a guess, bars for how the guesses spread, and the middle guess.
- For a pin, the picture with a heat map over it.

When it sees them follows the results setting, as for a poll: as answers arrive with `live`, and otherwise when the presenter reveals them or closes the question. Before that, and before anyone has answered, the slide shows no results. It lists the statements, items or options with empty tracks, hatched while an open question hides its results. A grid shows its ideas and empty axes, a guess the range to guess in, and a pin the picture alone.

A phone never gets the spread of answers or the run-off. Once a guest has sent an answer and may see results, their card shows one number beside each item: the average for scales and for 100 points, the total votes for quadratic voting, or the item's place for a ranking. The small slide on the phone draws no results.

On a grid, a guess and a pin, a phone gets no results at all, so `afterAnswer` behaves like `afterClose`.

| Layout | On their phone | On the big screen |
|---|---|---|
| `grid` | Their own places, never anyone else's | Averages and dots, once the results show |
| `guess` | Their own guess. When the presenter shows the answer, also the real number, how far off they were and how many of the others were further off | The spread and the middle guess, once the results show. The real number only after Show the answer |
| `pin` | Their own pin, never the other pins or the heat map | The heat map, once the results show |

The presenter window's panel shows one line in place of a poll's bars, such as the lowest-scoring statement, the winner so far or the busiest part of the picture. The phone remote shows the number of answers and the buttons.

### A guess's real number

A guess can have a real number. It is a setting, not a slot: set it with `poll.answer` on `add_slide` or `answer` on `update_poll`, and remove it with `clear_answer`. Don't write it in the question or in the notes of a shared deck. It must lie from `lowest` to `highest`, and 0 counts.

Guests don't get it until the presenter closes the question and presses **Show the answer**. Without a real number there is no such button.

If you change the real number after it was shown, it is hidden until the presenter presses **Show the answer** again. If you remove it, it is gone, and so is the button. Both hold for the PDF of the last talk too: if you set the number for your next talk, the last talk's PDF no longer shows one.

The presenter window shows the real number beside the middle guess once someone has answered. The phone remote doesn't show it.

### A pin's picture

A pin slide can't be added without its picture, so upload that first with `upload_image`. To draw one, take the size of `image_guide`'s slot `image`, as [`layouts/pin.md`](../src/contracts/layouts/pin.md) says.

If the picture doesn't load on a phone, the card shows its description instead and the two sliders still work. The phone asks for the picture again after a few seconds, then about every 30 seconds while the page is on screen, and as soon as it is back online.

### Words for the facilitator

Quadratic voting:

> You have 100 points to buy votes, and votes on one option cost their number squared: one vote costs 1 point, five cost 25 and ten take all 100. Back as many options as you like, and you don't have to spend everything, but you need at least one vote.

A run-off (`find`: `winner`):

> Your vote counts for the highest item on your list that is still in. Until one item has more than half the votes, the item with the fewest drops out and its votes move to each person's next choice.

If items tie for the fewest votes, the one with the worst average place goes out. If those are level too, the one written later goes out. Items with no votes go out together.

### Editing a question

While a round is open you can reword the question, its statements, items or options, and its labels. You can't change how many there are, `min`, `max`, `find`, `voting`, `lowest`, `highest` or a pin's picture, move a statement, item or option to another position, change the layout or delete the slide. Close the question first. A picture's description can change while the question is open.

After a round has closed, rewording keeps it. A change to how many statements, items or options there are, to `min`, `max`, `find`, `voting`, `lowest`, `highest`, a pin's picture or the layout, or a text that has moved to another position, turns the closed round into history: the slide is ready for the next round, which starts with Open, or on the next visit to the slide for a question that opens on arrival. The old round keeps its texts and settings in `get_poll_results`. If you put the slide back as it was before a new round opens, the old round is current again.

Changing a slide's layout between a question and another question or a poll sets `results` back to the new type's default (`live` for a poll, `scales`, `ranking` and `points`; `afterClose` for `grid`, `guess` and `pin`), keeps `opens` and drops a guess's real number. A ranking set to `afterClose` that becomes scales shows its results live until you set it again.

The print view leaves out a round whose texts or settings differ from the slide's, reworded texts included.

### Adding one with an agent

An agent adds a question with `add_slide`. Its `poll` object takes `results` and `opens`, and `answer` on a guess:

```json
{ "layout": "scales", "slots": { "question": "How do you feel about our releases?", "statements": ["We ship often enough", "A bad release is easy to undo"], "minLabel": "Disagree", "maxLabel": "Agree" } }
```

```json
{ "layout": "ranking", "slots": { "question": "What should we fix first?", "items": ["Slow builds", "Flaky tests", "Old docs"], "find": "winner" }, "poll": { "results": "afterClose" } }
```

```json
{ "layout": "points", "slots": { "question": "Where should next month go?", "options": ["Speed", "Reliability", "New features"], "voting": "quadratic" }, "poll": { "opens": "manual" } }
```

```json
{ "layout": "grid", "slots": { "question": "Which ideas are worth it?", "items": ["Faster builds", "New onboarding"], "x": ["Low effort", "High effort"], "y": ["Low value", "High value"] } }
```

```json
{ "layout": "guess", "slots": { "question": "How many tests do we have?", "lowest": 0, "highest": 5000 }, "poll": { "answer": 1840 } }
```

```json
{ "layout": "pin", "slots": { "question": "Where do you get stuck?", "image": { "image": "<id from upload_image>", "alt": "The checkout page" } } }
```

`update_slide` changes the slots. `update_poll` changes `results`, `opens` and a guess's `answer`. `open_poll`, `close_poll` and `get_poll_results` work as on a poll; `add_poll_option` doesn't, so add an option with `update_slide`. `get_poll_results` gives each round's `type`, `settings` and `results`; positions in `order` and `winner` count from 0. For the new three:

- A grid gives each idea's average place. It leaves out the single dots, in `open_poll` and `close_poll` too.
- A guess gives how many guessed in each part of the range, and the middle guess. It never gives the real number. An agent that can edit the deck has that from `update_poll`, and `open_poll` and `close_poll` return it in `settings`.
- A pin gives its pins, grouped where they are close, and the busiest of nine parts of the picture.

## Q&A and reactions

- While a deck is live, its guests get a second tab on their phone, Questions, beside the slide. A guest asks a question of up to 200 characters and upvotes the ones they want answered. On a Q&A slide the Slide tab points there too. Questions and upvotes belong to the live session and start fresh on the next Go live. A guest can ask 3 questions a minute and change their upvotes 30 times a minute, counted apart from poll answers. A guest can take back an upvote on their own question, as on any other, but an upvote on an answered question can't be added or removed.
- A question is anonymous unless the guest turns on "Show my name" and gives a name of up to 30 characters, which shows with that question only. A question is waiting, open or answered. Hidden and on screen are flags beside that: hiding works on a waiting or open question, and restoring brings back the state it had.
- Five reactions, under the slide on the phone: thumbs up, heart, laugh, wow and clap. They float up the edge of the big screen (30 at once, the rest fold into a "+N" chip) and add to a counter in the presenter panel. Other phones don't receive them. A guest can tap 10 times in 5 seconds. The server keeps totals for each session, slide and emoji, written every 5 seconds and when the session ends, and never a row per tap, so a restart loses up to 5 seconds of counts.
- Only a person who can present the deck sees questions and reactions on the big screen. In the presenter window `Q` opens and closes the Questions panel, where the presenter shows a question on screen, marks it answered, hides it or approves it. The phone remote has a Questions strip.
- Settings are per deck: questions `open`, `closed` (the list and upvotes stay) or `off` (no round and no Questions tab), review first (new questions wait for approval), names, reactions, and `show_on`. With `anySlide`, the default, Show on screen lays a card over whatever slide is up. With `qaSlide` a shown question appears only while a `qa` slide is up. A slide can also turn questions, reactions or both off while it is on screen: the reaction row hides and asking says "Questions are off on this slide", while the list and upvotes stay. Anyone who can present the deck changes them, live or not, from the presenter panel, the "Q&A and reactions" card on the deck page, or `update_qa`.
- The `qa` layout is the Q&A slide: its title over the room's five most upvoted open questions, or the one question shown on screen. An agent adds it with `add_slide`.
- A guest who can't ask gets a 409 with `questions_closed`, `questions_off` or `questions_off_here`. Phones receive the votes of only the questions another guest may see, at most twice a second. A guest's id is never sent with a question, an upvote or a reaction, and no one can list who asked or upvoted.
- An agent with edit access reads the room's questions with `get_questions` (text, name shown, state, votes and when asked, for each session that ran Q&A, newest first) and changes the settings with `update_qa`. It can't approve, hide, answer or show a question. `get_deck` returns the deck's `qa` settings and each session's reaction totals for each slide.
- The Measure is the questions asked in each session, and the share of the guests who joined who asked, upvoted or reacted at least once, both queries in [`measures.md`](measures.md). The 1,000-guest run is in [`load.md`](load.md).
