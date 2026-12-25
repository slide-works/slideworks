# The audience

How guests join a live talk from their phones, answer polls, scales and rankings, ask questions and react.

## Joining

- Every deck has a standing six-digit join code. **Go live** (the live chip in the player) opens a session behind it, and **End** closes it. Guests who arrive before Go live wait in a lobby.
- A guest opens `/join` and types the code, or scans the QR code, which opens `/j/<code>`. There is no name and no account. The phone mirrors the slide on screen, with no notes, timer or other slides sent to it.
- The `join` layout shows the code, the QR code and, if the layout allows it, how many have joined. A deck setting puts a small QR code and the code on every slide while live.
- The joined count, on the live chip and the `join` layout, counts each guest who joined the session once. It doesn't drop when a guest's phone locks or switches app, which closes the connection. A response rate still divides by the guests connected now.
- Set `SLIDEWORKS_JOIN_URL` for a short join domain such as `https://slideworks.live`. See [`self-hosting.md`](self-hosting.md#live-audience-join) for DNS, TLS and what the proxy must keep.
- Peak joined per session and the median time from the join slide to each join are SW-5's Measures, two queries in [`measures.md`](measures.md).

## Live polls

- A poll is a slide with the `poll` layout: a question of up to 120 characters and 2 to 8 options of up to 60 characters each, every option with its own text. An agent adds one with `add_slide`. The other settings are not slots: how many picks (one, or up to a number), when the counts show (live; after the poll closes; or after the guest has answered, which shows each guest the counts on their own phone once they have answered, and the room only when the presenter reveals them or the poll closes), the correct answer and whether it opens when the presenter reaches the slide or by hand. An agent sets them with `update_poll`.
- While the deck is live, a poll that opens on arrival opens when the presenter reaches its slide. A poll set to open by hand waits for Open. Either kind closes when the presenter moves to another slide. Coming back to a poll that opens on arrival reopens its round, with the answers it already had, so a poll is open whenever the presenter is on it; Close pressed on the slide holds until the presenter leaves. A phone that joined keeps showing the slide, and the poll card, with the question and the options, takes the place of the waiting card below it. A guest answers with a tap. Pick several has a Send button. A guest can change an answer while the poll is open, and each answer counts once.
- The presenter window has a poll panel and the phone remote has a poll strip. Both open and close the poll, reveal the counts, show the correct answer and start a new round, and earlier rounds are kept. In the presenter window the keys are `P` (open or close), `R` (reveal) and `A` (show answer). New round has no key.
- Only a person who can present the deck can run a poll, and the server checks it on every call. An agent with edit access can open and close a poll on a live deck (`open_poll`, `close_poll`) and read its results (`get_poll_results`), but can't reveal, show the answer or start a new round.
- Counts a guest may not see are never sent to that guest, and nobody can list who picked what: results are totals only.
- A guest can send 30 answers a minute. The server publishes new counts at most twice a second for each deck.
- The response rate of each closed round (the guests who answered, out of the guests who had joined when it closed) is SW-6's Measure, a query in [`measures.md`](measures.md). The 1,000-voter load run is in [`load.md`](load.md).

## Scales, ranking and 100 points

Three more layouts ask the room something on their phones: `scales`, `ranking` and `points`. Here they are called questions. A question runs the way a poll does, with rounds, the presenter's Open, Close, Reveal and New round, the `P` and `R` keys, the three results settings (`live`, `afterAnswer`, `afterClose`), opening on arrival or by hand, the limit of 30 answers a minute and totals only. Every template allows the three layouts.

| Layout | Slots, besides `question` (up to 120 characters) | What a guest does |
|---|---|---|
| `scales` | 1 to 8 `statements` of up to 80 characters. `min` (0 or 1, default 1) and `max` (up to 10, default 5) give 3 to 10 steps. `minLabel` and `maxLabel`, up to 24 characters each, name the ends | Taps a score for every statement |
| `ranking` | 3 to 8 `items` of up to 60 characters. `find` is `order` (default) or `winner` | Taps the items in order, first choice first. The last one fills itself in. Tapping a ranked item takes it out and the items after it move up, except that once all are ranked, tapping the one in last place does nothing |
| `points` | 2 to 8 `options` of up to 60 characters. `voting` is `points` (default) or `quadratic` | With `points`, shares out exactly 100 points in fives. With `quadratic`, buys votes (see below) |

The texts in a list must differ from each other. A guest taps **Send answer** once the input is complete, and can tap **Change my answer** while the question is open.

### What the room sees

The big screen shows:

- For scales, each statement with its average and a curve of how people answered.
- For a ranking, the items by average place, best first. With `find` set to `winner`, it shows the run-off instead, one column per count, and marks the items that go out, lead and win. The footer says when a tie was settled.
- For 100 points, the options with the most first, by average points per person, or by total votes in quadratic voting.

When it sees them follows the results setting, as for a poll. `live` is the default. Until then, and before anyone has answered, the slide lists the texts in written order with empty tracks, hatched while an open question hides its results.

A phone never gets the spread of answers or the run-off. Once a guest has sent an answer and may see results, their card shows one number beside each item: the average for scales and for 100 points, the total votes for quadratic voting, or the item's place for a ranking. The small slide on the phone draws no results.

The presenter window's panel and the phone remote show one line in place of a poll's bars, such as the lowest-scoring statement or the winner so far.

### Words for the facilitator

Quadratic voting:

> You have 100 points to buy votes, and votes on one option cost their number squared: one vote costs 1 point, five cost 25 and ten take all 100. Back as many options as you like, and you don't have to spend everything, but you need at least one vote.

A run-off (`find`: `winner`):

> Your vote counts for the highest item on your list that is still in. Until one item has more than half the votes, the item with the fewest drops out and its votes move to each person's next choice.

If items tie for the fewest votes, the one with the worst average place goes out. If those are level too, the one written later goes out. Items with no votes go out together.

### Editing a question

While a round is open you can reword the question, its texts and its labels. You can't change the number of texts, `min`, `max`, `find` or `voting`, move a text to another position, change the layout or delete the slide. Close the question first.

After a round has closed, rewording keeps it. A change to the number of texts, `min`, `max`, `find`, `voting` or the layout, or texts that have moved to other positions, turns the closed round into history: the slide is ready for the next round, which starts with Open, or on the next visit to the slide for a question that opens on arrival. The old round keeps its texts and settings in `get_poll_results`. If you put the slide back as it was before a new round opens, the old round is current again.

Changing a slide's layout between a question and another question or a poll sets `results` back to the new type's default, which is `live` for all of them, and keeps `opens`. A ranking set to `afterClose` that becomes scales shows its results live until you set it again.

The print view leaves out a round whose texts or settings differ from the slide's, reworded texts included.

### Adding one with an agent

An agent adds a question with `add_slide`. Its `poll` object takes `results` and `opens` only:

```json
{ "layout": "scales", "slots": { "question": "How do you feel about our releases?", "statements": ["We ship often enough", "A bad release is easy to undo"], "minLabel": "Disagree", "maxLabel": "Agree" } }
```

```json
{ "layout": "ranking", "slots": { "question": "What should we fix first?", "items": ["Slow builds", "Flaky tests", "Old docs"], "find": "winner" }, "poll": { "results": "afterClose" } }
```

```json
{ "layout": "points", "slots": { "question": "Where should next month go?", "options": ["Speed", "Reliability", "New features"], "voting": "quadratic" }, "poll": { "opens": "manual" } }
```

`update_slide` changes the slots and `update_poll` changes `results` and `opens`. `open_poll`, `close_poll` and `get_poll_results` work as on a poll; `add_poll_option` doesn't, so add an option with `update_slide`. `get_poll_results` gives each round's `type`, `settings` and `results`; positions in `order` and `winner` count from 0.

## Q&A and reactions

- While a deck is live, its guests get a second tab on their phone, Questions, beside the slide. A guest asks a question of up to 200 characters and upvotes the ones they want answered. Questions and upvotes belong to the live session and start fresh on the next Go live. A guest can ask 3 questions a minute and change their upvotes 30 times a minute, counted apart from poll answers. A guest can take back an upvote on their own question, as on any other, but an upvote on an answered question can't be added or removed.
- A question is anonymous unless the guest turns on "Show my name" and gives a name of up to 30 characters, which shows with that question only. A question is waiting, open or answered. Hidden and on screen are flags beside that: hiding works on a waiting or open question, and restoring brings back the state it had.
- Five reactions, under the slide on the phone: thumbs up, heart, laugh, wow and clap. They float up the edge of the big screen (30 at once, the rest fold into a "+N" chip) and add to a counter in the presenter panel. Other phones don't receive them. A guest can tap 10 times in 5 seconds. The server keeps totals for each session, slide and emoji, written every 5 seconds and when the session ends, and never a row per tap, so a restart loses up to 5 seconds of counts.
- Only a person who can present the deck sees questions and reactions on the big screen. In the presenter window `Q` opens and closes the Questions panel, where the presenter shows a question on screen, marks it answered, hides it or approves it. The phone remote has a Questions strip.
- Settings are per deck: questions `open`, `closed` (the list and upvotes stay) or `off` (no round and no Questions tab), review first (new questions wait for approval), names, reactions, and `show_on`. With `anySlide`, the default, Show on screen lays a card over whatever slide is up. With `qaSlide` a shown question appears only while a `qa` slide is up. A slide can also turn questions, reactions or both off while it is on screen: the reaction row hides and asking says "Questions are off on this slide", while the list and upvotes stay. Anyone who can present the deck changes them, live or not, from the presenter panel, the "Q&A and reactions" card on the deck page, or `update_qa`.
- The `qa` layout is the Q&A slide: its title over the room's five most upvoted open questions, or the one question shown on screen. An agent adds it with `add_slide`.
- A guest who can't ask gets a 409 with `questions_closed`, `questions_off` or `questions_off_here`. Phones receive the votes of only the questions another guest may see, at most twice a second. A guest's id is never sent with a question, an upvote or a reaction, and no one can list who asked or upvoted.
- An agent with edit access reads the room's questions with `get_questions` (text, name shown, state, votes and when asked, for each session that ran Q&A, newest first) and changes the settings with `update_qa`. It can't approve, hide, answer or show a question. `get_deck` returns the deck's `qa` settings and each session's reaction totals for each slide.
- The Measure is the questions asked in each session, and the share of the guests who joined who asked, upvoted or reacted at least once, both queries in [`measures.md`](measures.md). The 1,000-guest run is in [`load.md`](load.md).
