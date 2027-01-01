# Demo tools

Two commands that fill a local SlideWorks for a film or a try-out: one makes a live deck with every question type, the other brings the audience. Python 3 with its standard library, and Playwright (`demo-python` in the demo container) to draw the deck's picture.

**Use them on a copy of the app that you started yourself, never on the live site.** They write a deck, end that deck's earlier talks and send made-up answers.

```sh
demo-python tools/demo/deck.py --url http://127.0.0.1:5130 --email sam@example.com --password demo-password --out demo-deck.json
demo-python tools/demo/guests.py --deck demo-deck.json --guests 30 --seconds 20
```

| File | What it does |
|---|---|
| `deck.py` | Signs in, connects as an agent, makes the deck over `/mcp`, goes live, writes `demo-deck.json` and prints `READY <presenter url>`. |
| `guests.py` | Joins the talk as `--guests` phones and answers whichever question is on screen. |
| `mcp.py`, `picture.py` | `deck.py`'s connection to the app, and the picture on its pin slide. |
| `hub.py`, `answers.py` | One guest's live connection, and what the guests say. |

`demo-deck.json` is `{"url", "deck", "code", "joinUrl", "presenterUrl", "slides": [{"number", "layout", "title"}]}`, with slide numbers from 1. `guests.py` reads only `url` and `code`, so it also works with a deck of your own.

## The guests

- Start them after `deck.py` and wait for `JOINED 30`. Each is a phone of its own with a live connection, so the join slide counts them.
- They follow the presenter. When a question opens, all of them answer within `--seconds`, most in the first half. With a time limit, as in a quiz, they use at most 70% of it. Stay on a slide a few seconds longer than `--seconds` to have every answer in.
- A quiz question opens 3 seconds after the presenter starts it, and its answers come after that.
- They take their names when the quiz comes on screen.
- Going on early is fine: the guests who hadn't answered skip that question, and answer it if it comes back while it is open.
- They stop when the talk ends, after `--for <minutes>`, or on Ctrl-C or `kill`, and exit 0. They exit 1 when they can't join.
- Every question gets a line, such as `poll: 30 answered "How did last quarter feel?"`. A `REFUSED` line is a request the app said no to; an answer that arrives just as the presenter moves on is refused as `stale`.
- The same `--seed` (default 1) gives the same answers and names for the same deck, so two takes match. The order the answers arrive in can differ slightly, and with it the quiz's points.

The answers have a favourite and some spread. For `deck.py`'s own questions the guests also know the real number, the quiz's right answers, where the picture is busy and what to say in the open text (`answers.py`). A guest is never told a right answer, so for any other deck the room picks one of its own, and its open text is general.

The app counts a guest call from a phone that hasn't joined as a wrong code, and ten of those a minute shut out everyone at that address. `hub.py` refuses to make one.

## Tests

`python3 -m unittest discover -s tools/demo/tests` (no app, no Playwright). CI runs it in the `agent-tools` job.
