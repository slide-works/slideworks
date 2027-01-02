# Demo tools

Two commands that fill a local SlideWorks for a film or a try-out: one makes a live deck with every question type, the other brings the audience. Python 3 with its standard library, and Playwright (`demo-python` in the demo container) to draw the deck's picture.

**Use them on a copy of the app that you started yourself, never on the live site.** They write a deck, end that deck's earlier talks and send made-up answers. So both refuse any address but `localhost`, `127.0.0.1` and `[::1]`, before they send anything.

## Start a local copy first

From the repository root, with pnpm and the .NET SDK. The client is built first, because the app serves it. The data goes into a new folder outside the repository.

```sh
(cd src && pnpm install --frozen-lockfile --filter slide-works-client... && cd SlideWorks.Client && pnpm run build)

export DEMO_DATA=$(mktemp -d)
(
  cd src
  ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:5130 SLIDEWORKS_PUBLIC_URL=http://127.0.0.1:5130 \
  SLIDEWORKS_JOIN_URL=https://slideworks.live \
  SLIDEWORKS_DB_PATH=$DEMO_DATA/demo.db SLIDEWORKS_DATA_PATH=$DEMO_DATA/files \
  SLIDEWORKS_TEST_USER_EMAIL=sam@example.com SLIDEWORKS_TEST_USER_PASSWORD=demo-password \
  setsid dotnet run --no-launch-profile -p:NuGetAudit=false --project SlideWorks.WebApi > $DEMO_DATA/app.log 2>&1 &
  echo $! > $DEMO_DATA/app.pid
)
until curl -fs http://127.0.0.1:5130/health > /dev/null; do sleep 5; done
```

- The first start takes 2 to 20 minutes. If it is still not up after that, read `$DEMO_DATA/app.log`.
- The app makes the account from `SLIDEWORKS_TEST_USER_EMAIL` and `SLIDEWORKS_TEST_USER_PASSWORD`, and `deck.py` signs in with the same two. `demo-password` is a made-up word for a copy only this computer can reach. Never put a real password here.
- `SLIDEWORKS_JOIN_URL` is only what the slides and the QR code print, so that a film doesn't show `127.0.0.1`. The copy still serves its guests itself and sends nobody to that address. Never open the printed address: it is the real site. Leave the setting out for a try-out with a phone of your own.
- Stop it with `kill -- -$(cat $DEMO_DATA/app.pid)`.

## Run them

```sh
demo-python tools/demo/deck.py --url http://127.0.0.1:5130 --email sam@example.com --password demo-password --out demo-deck.json
demo-python tools/demo/guests.py --deck demo-deck.json --guests 30 --seconds 20
```

| File | What it does |
|---|---|
| `deck.py` | Signs in, connects as an agent, makes the deck over `/mcp`, goes live, writes `demo-deck.json` and prints `READY <presenter url>`. |
| `guests.py` | Joins the talk as `--guests` phones and answers whichever question is on screen. |
| `local.py` | The check that an address is on this computer. |
| `mcp.py`, `picture.py` | `deck.py`'s connection to the app, and the picture on its pin slide. |
| `hub.py`, `answers.py` | One guest's live connection, and what the guests say. |

`demo-deck.json` is `{"url", "deck", "code", "joinUrl", "presenterUrl", "slides": [{"number", "layout", "title"}]}`, with slide numbers from 1. `deck.py` checks that `--out` can be written before it starts, and anything that goes wrong is one line on stderr and exit 1. `guests.py` reads only `url` and `code`, so it also works with a deck of your own.

`joinUrl` is the guest page on this copy, whatever address the slides print.

An older copy, started to film how things were, gets the slides it knows. The slide types it doesn't know are in `leftOut` and on a `LEFT OUT` line: they are new since then.

## What to film

- **The big screen:** `<url>/d/<deck>?present`, 1920x1080, in a browser signed in as the same account. It follows the presenter.
- **A guest's phone:** `joinUrl`, at phone size, not signed in. It is one guest more than `--guests`.
- **The presenter window:** `presenterUrl`, signed in. Move on with `presenter-next-button`. It can stay out of the film.
- The first answers come within a second of the presenter moving on. To show them arrive, start the clip 0.3 seconds after the move: both screens are drawn by then, and the count is still 0.

## The guests

- Start them after `deck.py` and wait for `JOINED 30`. Each is a phone of its own with a live connection, so the join slide counts them.
- They follow the presenter. When a question opens, all of them answer within `--seconds`, most in the first half. With a time limit, as in a quiz, they use at most 70% of it. Stay on a slide a few seconds longer than `--seconds` to have every answer in.
- A quiz question opens 3 seconds after the presenter starts it, and its answers come after that.
- They take their names when the quiz comes on screen.
- Going on early is fine: the guests who hadn't answered skip that question, and answer it if it comes back while it is open.
- They stop when the talk ends, after `--for <minutes>`, or on Ctrl-C or `kill`, and exit 0. They exit 1 when they can't join.
- Every question gets a line, such as `poll: 30 answered "How did last quarter feel?"`. Guests who didn't answer are counted after it with the reason: `poll: 28 answered "..." (2 skipped: 1 hadn't got to it, 1 not connected)`.
- A `REFUSED` line is a request the app said no to; an answer that arrives just as the presenter moves on is refused as `stale`. `LOST` is a request that got no usable answer, and `FAILED` a fault in these scripts.
- When the app goes away or is busy, each guest joins again by itself. The wait doubles from 1 to 30 seconds, and is 30 at once when the app says there were too many requests.
- The same `--seed` (default 1) gives the same answers and names for the same deck, so two takes match. The order the answers arrive in can differ slightly, and with it the quiz's points.

The answers have a favourite and some spread. For `deck.py`'s own questions the guests also know the real number, the quiz's right answers, where the picture is busy and what to say in the open text (`answers.py`). A guest is never told a right answer, so for any other deck the room picks one of its own, and its open text is general.

The app counts a guest call from a phone that hasn't joined as a wrong code, and ten of those a minute shut out everyone at that address. `hub.py` refuses to make one.

## Tests

`python3 -m unittest discover -s tools/demo/tests` (no app, no Playwright). CI runs it in the `agent-tools` job.
