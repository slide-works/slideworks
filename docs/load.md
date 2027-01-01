# Load

`src/SlideWorks.LoadTest` is a console tool that plays an audience against a poll or a [question](#a-question): it joins voters as guests, has each
answer once, and reports how long the answer's write took and how long the results took to come back. It is run by hand
against a running app. There is no CI workflow for it, and it is not a test project, so `dotnet test` builds it and runs
nothing of its own; its option parsing, baseline arithmetic and tally matching are unit tested in `src/SlideWorks.UnitTest/LoadTest`.

## What it does

Each voter is a guest with a `sw_guest` cookie of its own. It:

1. connects to `/hubs/deck` over WebSockets and calls `JoinAudience(code)`, with at most 50 joins in flight (the app's join
   limiter allows 100 lookups in flight from one address),
2. reads the guest poll view (`GET /api/join/{code}/poll`), which the app gives only to a guest on the session's roster, so
   it comes after the join,
3. waits a random time inside `--seconds`, counted from when every voter has joined,
4. sends one answer (`PUT /api/join/{code}/poll/answer`), and
5. waits, up to `--results-timeout` seconds, for a `pollTally` on its own connection whose `answered` count includes its
   answer.

All durations are measured with `Stopwatch`, never by subtracting clock readings.

- **Write** is the time from sending the `PUT` to reading its response, for answers that got a 200.
- **Results** is the time from that 200 to the first `pollTally` for the round whose `answered` is at least the round's
  answered count before the run plus the number of answers acknowledged so far, this one included. Every acknowledged
  answer was committed first, so that tally includes it. A tally that was already there when the 200 arrived counts as 0.
  A voter that does not see such a tally within `--results-timeout` counts at the full timeout, so a slow app shows up as
  a high p95 rather than a missing one. When no voter sees one, or more voters time out than see
  one, results p95 is `n/a` (the received and timed-out counts are still shown), since the figure would mostly be the
  timeout itself.
- **Errors** are voters that failed to join or whose answer was not a 200 (a 409 stale, a 429, a timeout), and voters
  whose hub connection dropped, and voters whose tally did not arrive within `--results-timeout`. A voter counts as at most one error, so the error rate is errors divided by voters, and
  each kind is listed.
- **Dropped connections** are voters whose WebSocket failed to start, or closed (other than by the harness at the end)
  before their tally arrived. Each is one error, shown again as its own count in the table and the JSON line. A voter that
  dropped is not also counted as a results timeout and adds no results sample, so look at the dropped count before
  trusting results p95.

The run stops with an error, before joining anyone, when the poll is not open, or when its results setting is not live: a
guest gets no counts under another setting, so the starting count would read 0 and the results would look faster than they
are. Pass `--no-results` to run anyway with results timing off. Anyone else answering the poll during a run also makes the
results read low, so run it on a poll nobody else is using.

## Running it

### With the seeded load host (what the recorded runs use)

The acceptance project holds an explicit test, `LoadHostTests`, that is not a test: it starts the app (the production
`Program.cs` and DI on a real Kestrel port, in the Production environment, with its own database and data folder in a fresh
temporary folder) and seeds a live deck: slide 1 a quote, slide 2 a poll with four options and its default settings
(results live, opens on arrival), made through `POST /api/decks` and MCP `add_slide`, then Go live. Its only addition to the
production app is the test sign-in scheme, so the seed and the harness can act as the owner without Google. It writes
`URL`, `CODE`, `DECK`, `SLIDE`, `OWNER_COOKIE` and `HUB_URLS` to `$LOADHOST_DIR/seed.env` (and `LANGUAGES`, below), serves until `$LOADHOST_DIR/stop` exists
(or `LOADHOST_MINUTES`, default 60, pass), and deletes its database when it stops. `LOADHOST_PORT` defaults to 5510. No
suite runs it: it is `[Explicit]` and in the `LoadHost` category, so it runs only when selected by name, as below
(`--filter "FullyQualifiedName~LoadHostTests"`); a run that wants to be sure it is left out can also pass
`--filter "TestCategory!=LoadHost"`.

```bash
export LOADHOST_DIR=/tmp/load-host
dotnet build src/SlideWorks.AcceptanceTests -c Release && dotnet build src/SlideWorks.LoadTest -c Release
# Server GC, as the web SDK gives the app itself; the test host would otherwise run workstation GC.
DOTNET_gcServer=1 dotnet test src/SlideWorks.AcceptanceTests -c Release --no-build --filter "FullyQualifiedName~LoadHostTests" &
# once $LOADHOST_DIR/seed.env exists:
. $LOADHOST_DIR/seed.env
flock -w 900 /tmp/slideworks-test.lock dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --seconds 30 --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide $SLIDE
touch $LOADHOST_DIR/stop   # then check the port is free: ss -ltnp | grep 5510
```

#### A question

A question (`scales`, `ranking`, `points`, `grid`, `guess` or `pin`) runs on the poll's rounds and routes, so the run is
the poll's with two differences. Each voter reads `ask` from the view and sends random `values` the app accepts, where a poll's voter sends
`picks`. The host seeds slide 2 as a question when `LOADHOST_QUESTION` says which, each with its default settings. All open on
arrival. Scales, ranking and points show results live; a grid, a guess and a pin show them after the close, so set
`LOADHOST_RESULTS=live` to time their tallies, or pass `--no-results`.

| `LOADHOST_QUESTION` | Slide 2 |
|---|---|
| unset | the poll above |
| `ranking` | eight items, finding one winner (a run-off) |
| `scales` | eight statements, 1 to 10 |
| `points` | 100 points over eight options |
| `quadratic` | quadratic votes over eight options |
| `grid` | eight ideas on two axes. Each guest puts every idea in a cell no other guest has for that idea (up to 2,500 guests), so 1,000 guests make 8,000 dots, the most there can be |
| `guess` | a number from 0 to 10,000, with a real number the presenter can show. Each guest guesses anywhere in the range |
| `pin` | one picture. Each guest's pin is in a cell of its own |

| `LOADHOST_RESULTS` | When slide 2 shows its results |
|---|---|
| unset | the slide's default |
| `live`, `afterAnswer`, `afterClose` | that setting, made with `update_poll` before the deck goes live |

```bash
rm -f $LOADHOST_DIR/seed.env
LOADHOST_QUESTION=ranking DOTNET_gcServer=1 dotnet test src/SlideWorks.AcceptanceTests -c Release --no-build --filter "FullyQualifiedName~LoadHostTests" &
# once $LOADHOST_DIR/seed.env exists:
. $LOADHOST_DIR/seed.env
flock -w 900 /tmp/slideworks-test.lock dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --seconds 30 --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide $SLIDE
touch $LOADHOST_DIR/stop
```

A fresh host for each run gives each run a round with no answers in it. For a run to be measured, nothing else should be
running: where `AGENT_LOCK_SLOTS` is above 1 (see `tools/agent`), `flock` on the lock file takes one slot only, so take every
slot around the whole run instead:
`bash -c 'source tools/agent/lib.sh && agent_env && agent_locked --exclusive <command>'`.

The values come from `--seed` (default 1): the same seed gives the guest at each position the same answer. When in the window
each guest answers is not seeded. `--pick` is for a poll and is refused on a question (exit 1). `LOADHOST_QUESTION` can't be
set with `LOADHOST_LANGUAGES`.

The gate is the poll's, unchanged. A result counts for a voter when a tally's `answered` reaches the count that includes its
answer. A question's tally has `room` (one number per text) in place of `counts`, and the tool reads neither. It also
doesn't time the presenter's full results, which the big screen draws from. The app counts those before it sends the tally, so
the counting is in the results time; sending them to a big screen and drawing them there is not.

##### Results for questions

The build is branch commit 1a66b175, which holds release 1 of SW-10 and the SW-1806 fix (a join returns only once its
guest's row is saved). The machine: 16 threads of an i9-13900H laptop under WSL with 39 GB, harness and app on it over
loopback, SQLite, server GC, nothing else running. Each run had a fresh host and the presenter's probes
(`--owner-cookie`). In all nine, 1,000 voters answered, 1,000 received their tally and 0 timed out. The load average
(1 min) is given at the start and end of each run.

| Date (UTC) | Asked | Build | Voters | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-25 02:24 | poll | 1a66b175 | 1,000 | 30 | 2.9 | 5.5 | 10.1 | 16.4 | 484 | 0 of 1,000 (0 dropped) | 0.58 / 0.74 | pass |
| 2026-12-25 02:25 | poll | 1a66b175 | 1,000 | 30 | 3.4 | 5.2 | 9.3 | 100.2 | 479 | 0 of 1,000 (0 dropped) | 0.76 / 0.69 | pass |
| 2026-12-25 02:26 | poll | 1a66b175 | 1,000 | 30 | 2.6 | 5.1 | 9.2 | 100.1 | 477 | 0 of 1,000 (0 dropped) | 0.71 / 0.47 | pass |
| 2026-12-25 02:27 | run-off, 8 items | 1a66b175 | 1,000 | 30 | 3.0 | 5.2 | 11.0 | 131.6 | 477 | 0 of 1,000 (0 dropped) | 0.51 / 0.48 | pass |
| 2026-12-25 02:27 | run-off, 8 items | 1a66b175 | 1,000 | 30 | 4.3 | 5.3 | 11.1 | 124.8 | 484 | 0 of 1,000 (0 dropped) | 0.53 / 1.33 | pass |
| 2026-12-25 02:28 | run-off, 8 items | 1a66b175 | 1,000 | 30 | 2.8 | 5.2 | 8.4 | 133.6 | 482 | 0 of 1,000 (0 dropped) | 1.66 / 1.17 | pass |
| 2026-12-25 02:29 | scales, 8 statements | 1a66b175 | 1,000 | 30 | 3.0 | 5.4 | 10.6 | 52.7 | 481 | 0 of 1,000 (0 dropped) | 1.16 / 0.70 | pass |
| 2026-12-25 02:30 | scales, 8 statements | 1a66b175 | 1,000 | 30 | 3.1 | 5.3 | 12.5 | 137.0 | 481 | 0 of 1,000 (0 dropped) | 0.89 / 1.39 | pass |
| 2026-12-25 02:31 | scales, 8 statements | 1a66b175 | 1,000 | 30 | 3.3 | 5.3 | 9.3 | 37.1 | 483 | 0 of 1,000 (0 dropped) | 1.36 / 0.59 | pass |

Every run passes the poll's gate. The questions took as long as the poll on the same day: results p95 was 477 to 484 ms
for all three, and write p95 was 8.4 to 12.5 ms for the questions against 9.2 to 10.1 ms for the poll. Write p99 varied
more, from 16 to 100 ms on the poll and 37 to 137 ms on the questions. A results p95 near 480 ms is the publisher's tick
(see [How to read results p95](#results)). These runs don't show how long a big screen takes to draw, anything about a
real network, or whether the numbers in `room` are right, and points and quadratic weren't measured.

#### A time limit

This run checks that a room that answers at the last moment loses no answer. `LOADHOST_LIMIT=<seconds>` gives slide 2 a
[time limit](audience.md#time-limits), and `--last <seconds>` has every voter answer at a random moment in that many
seconds before it runs out. The tool waits until then once everyone has joined, so the limit must be long enough for the
joins too: 30 s is plenty for 1,000 voters on the load host. `--last` takes the place of `--seconds`, and can't go with
`--close-at` or `--then`. On a poll with no limit it stops with an error.

A run closes the round, so start a fresh host for each one, and remove the old `seed.env` first. Hold every slot of the
test lock, so nothing else runs beside it:

```bash
rm -f $LOADHOST_DIR/seed.env
LOADHOST_LIMIT=30 DOTNET_gcServer=1 dotnet test src/SlideWorks.AcceptanceTests -c Release --no-build --filter "FullyQualifiedName~LoadHostTests" &
# once $LOADHOST_DIR/seed.env exists:
. $LOADHOST_DIR/seed.env
bash -c 'source tools/agent/lib.sh && agent_env && agent_locked --exclusive "$@"' _ \
  dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --last 5 --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide $SLIDE
touch $LOADHOST_DIR/stop
```

The report sorts the voters who joined:

- **Accepted**: the app answered 200.
- **Refused as too late**: a 409 that says `late`. This is the limit working, so it isn't an error.
- **Refused though in time**: a 409 without `late`.
- **Failed for another reason**: any other status, or no response.
- **No round**: the voter joined and had no open round to answer.

Besides the usual gate, the run fails if even one answer was refused though in time or failed for another reason, if even
one late answer was sent more than 1 s before the end, or if these five don't add up to the voters who joined.

The server decides whether an answer arrived in time, from the moment the app starts handling the request. The tool
can't decide it from its own clock: an answer sent just before the end can rightly arrive just after it. Instead it
relies on what the server says. Each voter's answer is its first, for the round its phone was just shown, so nothing but
the time can make it stale. A 409 without `late` therefore means the server had the answer in time and refused it anyway,
for instance because it saved it only after the round had closed.

The tool checks a `late` in two ways. From the clock in one view read it knows a moment up to which the round certainly
still had time, so a `late` refusal that was already back by then is wrong, and counts as refused though in time. And an
answer sent more than 1 s before the end, which is as long as a whole write may take, yet refused as late, was waiting for
the app to get to it. The report counts those and says how long before the end the earliest late answer was sent. A
server that stamps the arrival less than 1 s too late passes both checks.

The 1 s rule is for a tool and an app on the same machine. Over a real network, one slow answer can break it without any
fault in the app.

##### Results with a time limit

The build is commit 8d325ca6, which holds release 1 of SW-11. The machine is a laptop with 16 threads (Intel Core Ultra X7
358H) and 23 GB under WSL, tool and app on it over loopback, SQLite, server GC. No other tests or builds ran. Each run had
a fresh host and the presenter's probes (`--owner-cookie`). The first three polls had a 30 s limit and `--last 5`. The
other three had no limit and `--seconds 30`.

| Date (UTC) | Poll | Joined | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-27 03:10 | 30 s limit | 1,000 | last 5 | 2.0 | 4.3 | 42.0 | 142.1 | 481 | 0 | 3.51 / 3.92 | pass |
| 2026-12-27 03:10 | 30 s limit | 1,000 | last 5 | 1.8 | 4.6 | 40.7 | 54.1 | 488 | 0 | 3.69 / 2.63 | pass |
| 2026-12-27 03:11 | 30 s limit | 999 | last 5 | 1.8 | 4.1 | 18.9 | 117.5 | 481 | 1 (a join) | 2.58 / 1.81 | pass |
| 2026-12-27 03:12 | no limit | 1,000 | 30 | 1.6 | 5.0 | 19.1 | 27.4 | 478 | 0 | 1.75 / 1.18 | pass |
| 2026-12-27 03:12 | no limit | 1,000 | 30 | 1.7 | 4.9 | 17.4 | 61.7 | 481 | 0 | 1.17 / 2.16 | pass |
| 2026-12-27 03:13 | no limit | 1,000 | 30 | 1.9 | 5.0 | 18.2 | 108.5 | 477 | 0 | 2.07 / 1.59 | pass |

How the answers to the polls with a limit were sorted:

| Run | Accepted | Refused as too late | Refused though in time | Failed for another reason | No round |
|---|---|---|---|---|---|
| 1 | 1,000 | 0 | 0 | 0 | 0 |
| 2 | 1,000 | 0 | 0 | 0 | 0 |
| 3 | 999 | 0 | 0 | 0 | 0 |

Every guest who joined had their answer accepted, though all of them answered in the last 5 s. In run 3 one guest's join
request got no response, so that guest never answered. Write p95 was 19 to 42 ms with the limit and 17 to 19 ms without,
where the same answers were spread over 30 s. Results p95 was the same for both.

No answer came late in these runs, so they don't show a late refusal under load. They don't measure word clouds or open
text either, which save each answer on its own.

#### A quick poll

`--quick <preset>` has the tool start a quick poll before the run and close it when the run ends, also
after a failed or cancelled one. The voters answer it as they answer a slide's poll. The presets are `yesNo`,
`yesNoNotSure`, `agree`, `abcd`, `rating`, `number`, `cloud` and `text`. The last two need `--no-results` and
take no `--pick`. `--quick` needs `--owner-cookie`, `--deck` and `--slide`, and the slide
must have no question of its own: on the load host that is slide 1, not the `SLIDE` in `seed.env`, which is the poll.

A choice preset (`yesNo`, `yesNoNotSure`, `agree`, `abcd`):

```bash
dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --seconds 30 \
  --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide 1 --quick yesNo
```

`number` shows its results only once it closes, so it needs `--no-results`:

```bash
dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --seconds 30 \
  --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide 1 --quick number --no-results
```

`rating` and `number` are answered with random values (`--seed`) and refuse `--pick`. `--quick` can't go with `--close-at`,
`--then` or `--last`.

##### Results for quick polls

The build is branch commit 17a2c3ac, with every quick poll task of release 1 in it. The machine: 16 threads of a Core Ultra
X7 358H laptop under WSL with 23 GB, harness and app on it over loopback, SQLite, server GC. No build or test ran beside
them, only a few background containers. Each run had a fresh host and the presenter's probes (`--owner-cookie`). `poll` is
the load host's own poll slide, measured the same evening to compare with. The load average (1 min) is given at the start
and end of each run.

| Date (UTC) | Asked | Build | Voters | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-30 15:34 | poll | 17a2c3ac | 1,000 | 30 | 2.8 | 4.7 | 8.1 | 64.9 | 479 | 0 of 1,000 (0 dropped) | 2.87 / 2.01 | pass |
| 2026-12-30 15:34 | quick, yesNo | 17a2c3ac | 1,000 | 30 | 2.8 | 4.9 | 8.9 | 74.2 | 481 | 0 of 1,000 (0 dropped) | 2.01 / 1.77 | pass |
| 2026-12-30 15:35 | quick, rating | 17a2c3ac | 1,000 | 30 | 3.5 | 5.0 | 8.9 | 114.4 | 483 | 0 of 1,000 (0 dropped) | 1.70 / 1.79 | pass |
| 2026-12-30 15:36 | quick, number | 17a2c3ac | 1,000 | 30 | 3.2 | 5.1 | 12.8 | 139.9 | n/a | 0 of 1,000 (0 dropped) | 1.79 / 1.53 | pass |
| 2026-12-30 15:37 | quick, yesNo | 17a2c3ac | 1,000 | 30 | 2.8 | 5.1 | 11.5 | 127.5 | 483 | 0 of 1,000 (0 dropped) | 1.53 / 1.68 | pass |
| 2026-12-30 15:38 | poll | 17a2c3ac | 1,000 | 30 | 2.9 | 4.9 | 7.8 | 64.6 | 485 | 0 of 1,000 (0 dropped) | 1.68 / 2.29 | pass |

Every run passes the poll's gate, and all 1,000 voters answered in each. In the runs that show results while the poll is
open, all 1,000 received their tally. Write p95 was 8.9 to 12.8 ms for the quick polls against 7.8 and 8.1 ms for the poll
slide. Write p99 was higher too, 74 to 140 ms against 65 ms, from one or two runs each. A results p95 near 480 ms is the
publisher's tick (see [How to read results p95](#results)). `number` has no results time, because its results stay hidden
until it closes. `yesNoNotSure`, `agree` and `abcd` weren't measured, and neither was a real network.

##### Results for word clouds and short texts

The machine is the same as above. The build is branch commit 2028ba74, except in the first row. `cloud` and `text` are quick
polls run with `--no-results`, so they have no results time. The tool sends one word of five or six characters, 40 different
ones in all.

| Date (UTC) | Asked | Build | Voters | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-31 16:28 | quick, text | f342fa17 | 1,000 | 30 | 7.4 | 6,760 | 13,678 | 15,161 | n/a | 0 of 1,000 (0 dropped) | 4.91 / 16.23 | **fail** |
| 2026-12-31 17:00 | quick, text | 2028ba74 | 1,000 | 30 | 5.0 | 11.1 | 310 | 502 | n/a | 0 of 1,000 (0 dropped) | 5.93 / 4.55 | pass |
| 2026-12-31 17:01 | quick, text | 2028ba74 | 1,000 | 30 | 4.9 | 14.1 | 348 | 742 | n/a | 0 of 1,000 (0 dropped) | 4.55 / 4.25 | pass |
| 2026-12-31 17:02 | quick, cloud | 2028ba74 | 1,000 | 30 | 4.5 | 9.1 | 166 | 460 | n/a | 0 of 1,000 (0 dropped) | 4.25 / 4.20 | pass |
| 2026-12-31 17:03 | poll | 2028ba74 | 1,000 | 30 | 2.6 | 5.3 | 10.3 | 133.2 | 475 | 0 of 1,000 (0 dropped) | 4.20 / 3.03 | pass |
| 2026-12-31 17:03 | quick, cloud | 2028ba74 | 1,000 | 30 | 4.3 | 7.3 | 159 | 309 | n/a | 0 of 1,000 (0 dropped) | 3.03 / 3.61 | pass |

In the first row each guest's send waited while the whole list went to every phone. Since SW-2187 the list goes out at most
twice a second and no send waits for it.

Every update still carries the whole list, so longer answers cost more. These runs used a changed copy of the tool, with a
different answer of about 55 characters from each guest, or three words of up to 11 characters for the cloud. Other work ran
on the machine beside them (load average 3 to 15).

| Asked | Voters | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Errors | Gate limits |
|---|---|---|---|---|---|---|
| text | 300 | 25 | 198 | 373 | 0 | within |
| text | 500 | 12 | 165 | 314 | 0 | within |
| text | 700 | 13 | 224 | 490 | 0 | within |
| text | 1,000 | 63 | 5,517 | 6,204 | 0 | **over** |
| cloud | 1,000 | 15 | 322 | 620 | 0 | within |

So count on a short text for up to about 700 guests answering within 30 s. With 1,000, sends can take 5 to 6 s, though none
was lost. `open-text` slides use the same code.

#### The presenter's screens and actions

A run like the one above has no screen that receives the presenter's full results (`pollControl`), and every phone reads
its view only once. These options add both. All need `--owner-cookie`, `--deck` and `--slide`, and without them a run is
as before.

- `--screens <n>` connects `n` screens as the presenter window and the big screen do (`WatchAudience`). The report gives,
  for each, how many `pollControl` messages came, their size, their rate while guests were answering, and how far behind
  the first screen it was.
- `--slow-screen <kbit/s>` adds one more screen behind a slow link. The link is inside the tool and needs no special
  rights: it reads what the app sends no faster than that. About 0.4 MB waits in the app's own send buffer on Linux before
  the app itself feels the slowness, so a short run of small messages shows nothing.
- `--then <actions>` has the presenter do these, in this order, once the answers are in: `reveal`, `close`, `answer` (show
  a guess's real number). After each, every phone reads its view as the real one does
  (`questionAnswerSession.ts`): at once after a reveal or a close, and after a random wait of up to 3 s when the real
  number is shown, which only guests who answered do. `reveal` needs a slide whose results are not live. `--then` can't go
  with `--close-at`.
- `--settle <seconds>` (default 2) is how long the presenter waits before each action, so the last publishes and reads are
  done. A slow screen catches up in that time: after 2 s at 1,000 kbit/s about 250 kB has drained, the close's own message
  fits in the app's send buffer again, and the close returns at once. To time a close against a screen that is behind, use
  `--settle 0`.
- `--rounds <n>` repeats the answers and the actions, starting a new round between them (the phones read then too). Later
  rounds are the ones that show what a slide's earlier rounds cost.
- `--host-stats <file>` reads the counters the load host writes when `LOADHOST_STATS=<file>` is set.

For each action the report gives the request's time; how many phones read, failed or never read; the read's p50, p95 and
maximum; p95 from the action to the phone hearing of it and to its read being done; and the view's size. With
`--host-stats` it adds, for the app's process over the action: database commands, the time to their first row, the time
their rows were read (which includes turning them into objects), CPU time, memory allocated, and the working set before
and at its highest. The host's counters leave out the tool, which is another process.

The database time is added up over all the commands, and many run at the same time when every phone reads at once, so it
can be far longer than the action itself. It is SQLite's, in the app's own process, and says nothing about Postgres.

Each action also has the tool's own CPU time and the longest its 100 ms timer was late. When either is high, the tool may
be what was slow, and a failed read limit can't be put down to the app. The read p95 is the request's own time; "heard p95"
and "done p95" count from the action and are what a guest waits, so give all three. Only the reads that arrived count in
"heard" and "done".

An action that gets no response in 30 s is reported as `answered 0`, and one the app answers with a server error keeps the
reads it brought: the run goes on to its report.

A read that fails or never comes is one error for that guest, so it counts in the error gate, and a missing one counts at
its full wait in the percentiles. The gate also fails when an action is refused or when the read p95 after it is not under
2 s, the limit results have.

#### Release 2's runs

The measurements for the grid and the guess, each run three times on a fresh host, with a poll on the same day beside
them. Start each host with the settings in the table. For every run but the plain poll, also set
`LOADHOST_STATS=$LOADHOST_DIR/stats.log` and give the tool `--host-stats $LOADHOST_DIR/stats.log`; the plain poll has
neither, so it is release 1's run. All use `--voters 1000`, with `--seconds 30` unless the table says otherwise.

The slow screen is behind by more the longer guests answer: in 30 s its backlog holds up the publisher only for the last
few seconds. So that run lasts 90 s and doesn't wait before the close, and a grid run of 90 s on fast screens stands beside
it.

| Run | Host | Tool |
|---|---|---|
| a poll, as release 1's | nothing set | nothing more |
| a grid, live, three screens | `LOADHOST_QUESTION=grid LOADHOST_RESULTS=live` | `--screens 3 --then close` |
| a grid, live, three screens, 90 s | `LOADHOST_QUESTION=grid LOADHOST_RESULTS=live` | `--seconds 90 --screens 3 --then close` |
| a grid, live, one screen on a slow link, 90 s | `LOADHOST_QUESTION=grid LOADHOST_RESULTS=live` | `--seconds 90 --screens 2 --slow-screen 1000 --settle 0 --then close` |
| a grid, revealed and closed, five rounds | `LOADHOST_QUESTION=grid` | `--no-results --screens 1 --rounds 5 --then reveal,close` |
| a guess, revealed, closed and answered, five rounds | `LOADHOST_QUESTION=guess` | `--no-results --screens 1 --rounds 5 --then reveal,close,answer` |
| a poll, revealed and closed, five rounds | `LOADHOST_RESULTS=afterClose` | `--no-results --screens 1 --rounds 5 --then reveal,close` |

Round 1's reveal is not like the later actions: up to 1,000 new connections and the first burst on a freshly started app.
Later actions reuse the connections, so compare round 5 with round 2 as well as with round 1.

The load host is one process with no Redis, so none of these says how two instances behind a load balancer behave.

##### Results for the grid and the guess

The build is branch commit 03da8164. The machine is a laptop with 16 threads and 39 GB under WSL, harness and app on it
over loopback, SQLite, server GC. No other tests or builds ran; the usual background services and an editor did. The runs
started between 2026-12-25 21:35 and 22:23 UTC, each on a fresh host. In all 21, 1,000 of 1,000 guests joined, there
were no errors, and every read after a presenter's action arrived. The load average (1 min) is given at the start and end
of each run.

**The poll of the day, and a live grid with three screens.** Eight ideas and 1,000 guests, so up to 8,000 answers are on
the grid. After the answers the presenter closes the question.

| Date (UTC) | Run | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-25 21:35 | poll | 2.9 | 5.1 | 9.9 | 128.8 | 478 | 0 | 1.12 / 0.95 | pass |
| 2026-12-25 21:36 | poll | 3.1 | 5.3 | 10.4 | 105.4 | 483 | 0 | 1.03 / 0.82 | pass |
| 2026-12-25 21:37 | poll | 3.0 | 5.2 | 11.2 | 138.7 | 485 | 0 | 0.84 / 1.20 | pass |
| 2026-12-25 21:38 | grid, live, 3 screens | 3.2 | 5.1 | 10.2 | 126.1 | 482 | 0 | 1.25 / 2.34 | pass |
| 2026-12-25 21:38 | grid, live, 3 screens | 2.8 | 5.2 | 7.4 | 13.1 | 483 | 0 | 2.23 / 1.79 | pass |
| 2026-12-25 21:39 | grid, live, 3 screens | 3.3 | 5.4 | 10.7 | 90.9 | 487 | 0 | 1.81 / 0.94 | pass |

The close of the three grid runs, and what the screens received:

| Run | Close request (ms) | Read p95 (ms) | Heard p95 (ms) | Done p95 (ms) | Reads failed or missing | App CPU (ms) | App memory, before / peak (MB) | Messages per screen | Largest message (bytes) | Behind the first screen, p95 (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 498 | 436 | 78 | 497 | 0 | 4,043 | 566 / 596 | 62 | 111,257 | 2 |
| 2 | 550 | 462 | 94 | 540 | 0 | 4,326 | 535 / 578 | 62 | 111,257 | 2 |
| 3 | 583 | 479 | 99 | 544 | 0 | 4,931 | 513 / 552 | 62 | 111,257 | 3 |

All six runs pass: write p95 under 1 s, results p95 under 2 s and errors under 1%, and for the grid an accepted close with
a read p95 under 2 s.

**A slow screen.** The same grid with answers spread over 90 s, once with three screens on loopback and once with two of
those and a third behind a 1,000 kbit/s link. The slow runs have `--settle 0`; the others wait the usual 2 s before the
close. "Longest probe" is the slowest of the presenter probes, made from the first answer until the run ended, so the close
and its reads are in it: a new guest's join, a new player's join and a presenter's move.

| Date (UTC) | Run | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-25 21:40 | all screens fast | 3.8 | 5.6 | 9.1 | 17.4 | 485 | 0 | 0.95 / 0.35 | pass |
| 2026-12-25 21:42 | all screens fast | 3.0 | 5.4 | 9.1 | 50.2 | 485 | 0 | 0.48 / 0.38 | pass |
| 2026-12-25 21:44 | all screens fast | 2.9 | 5.5 | 11.0 | 86.8 | 480 | 0 | 0.48 / 1.20 | pass |
| 2026-12-25 21:46 | one screen at 1 Mbit/s | 3.5 | 5.5 | 9.1 | 58.6 | 1,588 | 0 | 1.31 / 0.61 | pass |
| 2026-12-25 21:48 | one screen at 1 Mbit/s | 2.6 | 5.5 | 9.9 | 24.3 | 1,398 | 0 | 0.65 / 0.22 | pass |
| 2026-12-25 21:50 | one screen at 1 Mbit/s | 2.9 | 5.4 | 7.8 | 16.8 | 1,426 | 0 | 0.42 / 0.64 | pass |

| Run | Messages per fast screen | Slow screen behind, p95 / max (ms) | Close request (ms) | Read p95 (ms) | Heard p95 (ms) | Done p95 (ms) | Reads failed or missing | App CPU (ms) | App memory, before / peak (MB) | Longest probe: guest / player / step (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| fast 1 | 182 | none | 274 | 528 | 57 | 583 | 0 | 4,822 | 468 / 553 | 317 / 181 / 159 |
| fast 2 | 182 | none | 125 | 583 | 92 | 638 | 0 | 4,931 | 483 / 573 | 171 / 177 / 169 |
| fast 3 | 182 | none | 624 | 544 | 64 | 602 | 0 | 4,846 | 474 / 551 | 168 / 319 / 26 |
| slow 1 | 164 | 2,830 / 3,259 | 1,311 | 458 | 83 | 534 | 0 | 4,588 | 485 / 561 | 1,312 / 1,308 / 1,306 |
| slow 2 | 166 | 2,922 / 3,378 | 796 | 514 | 254 | 722 | 0 | 5,019 | 511 / 575 | 823 / 902 / 1,011 |
| slow 3 | 164 | 2,867 / 3,221 | 725 | 471 | 77 | 541 | 0 | 4,483 | 493 / 559 | 1,267 / 826 / 1,299 |

All six runs pass by the same gate: write p95 under 1 s, results p95 under 2 s, errors under 1%, an accepted close and a
read p95 under 2 s.

**Reveal, close and the real number.** Five rounds in each run; rounds 1, 2 and 5 are shown. Each figure is the worst of
the three runs, taken column by column, so one row can mix runs; the failed or missing reads are the three runs added up.
"Heard" and "done" count from the presenter's action.

| Question | Action | Round | Read p95 (ms) | Heard p95 (ms) | Done p95 (ms) | Reads failed or missing | App CPU (ms) | App memory peak (MB) |
|---|---|---|---|---|---|---|---|---|
| grid | reveal | 1 | 615 | 71 | 681 | 0 | 5,649 | 558 |
| grid | reveal | 2 | 557 | 30 | 586 | 0 | 5,593 | 549 |
| grid | reveal | 5 | 635 | 32 | 667 | 0 | 5,264 | 606 |
| grid | close | 1 | 544 | 148 | 610 | 0 | 4,846 | 559 |
| grid | close | 2 | 480 | 176 | 511 | 0 | 4,382 | 577 |
| grid | close | 5 | 555 | 421 | 582 | 0 | 4,377 | 620 |
| guess | reveal | 1 | 568 | 66 | 601 | 0 | 5,177 | 584 |
| guess | reveal | 2 | 526 | 224 | 541 | 0 | 4,345 | 518 |
| guess | reveal | 5 | 637 | 315 | 665 | 0 | 5,503 | 497 |
| guess | close | 1 | 714 | 364 | 777 | 0 | 6,529 | 589 |
| guess | close | 2 | 465 | 36 | 483 | 0 | 3,903 | 518 |
| guess | close | 5 | 517 | 53 | 563 | 0 | 4,235 | 497 |
| guess | show the answer | 1 | 4 | 43 | 2,907 | 0 | 3,129 | 565 |
| guess | show the answer | 2 | 4 | 19 | 2,897 | 0 | 2,818 | 519 |
| guess | show the answer | 5 | 5 | 21 | 2,887 | 0 | 2,569 | 483 |
| poll | reveal | 1 | 897 | 62 | 926 | 0 | 9,009 | 580 |
| poll | reveal | 2 | 944 | 59 | 974 | 0 | 10,489 | 527 |
| poll | reveal | 5 | 742 | 29 | 771 | 0 | 7,749 | 543 |
| poll | close | 1 | 549 | 226 | 594 | 0 | 4,410 | 556 |
| poll | close | 2 | 636 | 255 | 666 | 0 | 4,975 | 527 |
| poll | close | 5 | 521 | 22 | 540 | 0 | 3,992 | 535 |

| Date (UTC) | Run | Write p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|
| 2026-12-25 21:52 | grid | 10.5 | 0 of 1,000 | 0.67 / 0.43 | pass |
| 2026-12-25 21:56 | grid | 9.5 | 0 of 1,000 | 0.48 / 0.52 | pass |
| 2026-12-25 21:59 | grid | 10.3 | 0 of 1,000 | 0.51 / 0.27 | pass |
| 2026-12-25 22:03 | guess | 9.6 | 0 of 1,000 | 0.33 / 0.33 | pass |
| 2026-12-25 22:07 | guess | 8.8 | 0 of 1,000 | 0.38 / 1.26 | pass |
| 2026-12-25 22:12 | guess | 11.1 | 0 of 1,000 | 1.14 / 1.88 | pass |
| 2026-12-25 22:16 | poll | 9.7 | 0 of 1,000 | 1.89 / 0.44 | pass |
| 2026-12-25 22:20 | poll | 9.9 | 0 of 1,000 | 0.60 / 0.73 | pass |
| 2026-12-25 22:23 | poll | 10.3 | 0 of 1,000 | 1.06 / 0.41 | pass |

All nine runs pass. Results are not timed here (`--no-results`), so the gate is write p95 under 1 s, errors under 1%, every
action accepted and a read p95 under 2 s after each.

###### What the numbers mean

A screen on a slow link makes results reach phones later. Results p95 was 1,398 to 1,588 ms with it and
480 to 485 ms without, about 0.9 to 1.1 s more and still inside the 2 s gate. The publisher was held
up for every screen: a fast one got 164 to 166 messages in the slow runs against 182. The slow screen
itself ran 2.8 to 2.9 s behind the first one (p95). A full message is 111 kB, and two a second are about
1.8 Mbit/s, more than that link carries. The close request took 725 to 1,311 ms against 125 to 624 ms,
while the phones' reads after it were much the same. The slow runs also closed without the usual 2 s wait, so the slow
screen may not be the only reason. A longer question than 90 s wasn't measured.

The slow screen also touched things that are not results. The longest probe was
823 to 1,312 ms in the slow runs and 26 to 319 ms in the 90 s runs beside them. The medians stayed low, so this
is a few slow moments. These runs don't show which send a join or a presenter's move was waiting for.

The reads show no steady rise over the five rounds. The reveal's read p95 in the three runs was 522 to 615 ms in
round 1 and 443 to 635 ms in round 5 for the grid, 551 to 568 and 296 to 637 ms for the guess,
and 829 to 897 and 625 to 742 ms for the poll. From round 2 to round 5 it rose in two of three runs for the grid and
the guess, and in one for the poll. The runs differ from each other more than the rounds do. In the runs where
"heard" is high, the read is usually shorter, so "done" moves less than either.

A poll's reveal costs more than a grid's or a guess's: read p95 558 to 944 ms against
443 to 635 ms for the grid. The app spent 2.4 to 4.2 s reading rows (added up over all reads) after a
poll's reveal and 0.2 to 0.3 s after a grid's. The code explains it. Once a poll's results are out, each
phone's read loads all the round's answers to count them, while a grid and a guess send a phone no numbers and only count
the rows. After a close the figures are already stored.

The real number is read over a random 0 to 3 s on purpose, so its "done" is near 3 s (2,837 to 2,907 ms) while
the read itself takes 3 to 5 ms.

The tool was not what was slow. During the actions its 100 ms timer was never late by more than 21 ms, and it used at
most 888 ms of processor time in one action, against 10,489 ms for the app's largest. It doesn't record either
figure while guests are answering.

The memory allocated, which the tool also prints, is left out. In these runs the load host read the runtime's running
estimate, which lags: one run shows 0 MB for a close, and others show little in one action and about twice the usual
figure in the next. No other figure here comes from that counter. The load host now reads the exact count, which costs
the runtime more, so runs with `--host-stats` from now on may come out a little slower than these.

###### The day's poll beside release 1's

Results p95 is the same: 478 to 485 ms today and 477 to 484 ms in release 1's three poll runs above. Writes were a little
slower: p95 9.9 to 11.2 ms against 9.2 to 10.1 ms, and p99 105 to 139 ms against 16 to 100 ms. Both are far
under the 1 s limit, and these runs don't say why they differ.

###### What these numbers do not show

- SQLite and one process. There is no Redis and no second process, so nothing here says how two instances behind a load
  balancer behave. That measurement was left out because the load host runs one process without Redis.
- One machine for the app, the guests and the screens, over loopback: no network delay or loss, no TLS, no proxy. The slow
  screen's link is a limit inside the tool.
- No real phones: the tool reads each message and draws nothing.
- Nothing about how long a big screen takes to draw 111 kB of dots.
- The pin, scales, ranking and points after a reveal were not measured here.

#### Translated decks and other settings

With `LOADHOST_LANGUAGES=th,ja` (codes the host has lines for: `th`, `ja`, `es`) the seed also turns translations on over
MCP, as an agent would (`set_translations` with primary `en` and those languages, then `translate_slides` once per
language with every line of both slides), and writes `LANGUAGES=en,th,ja` to `seed.env`. Any other code fails the seed with
`LOADHOST_LANGUAGES: the load host has no lines for {code}; use th, ja or es.` Unset, the seed is the one above and `seed.env` has no
`LANGUAGES`. Then run the tool with `--languages $LANGUAGES`:

```bash
LOADHOST_LANGUAGES=th,ja DOTNET_gcServer=1 dotnet test src/SlideWorks.AcceptanceTests -c Release --no-build --filter "FullyQualifiedName~LoadHostTests" &
. $LOADHOST_DIR/seed.env
flock -w 900 /tmp/slideworks-test.lock dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --url $URL --hub-urls $HUB_URLS --code $CODE --voters 1000 --seconds 30 --owner-cookie "$OWNER_COOKIE" --deck $DECK --slide $SLIDE \
  --languages $LANGUAGES
```

Two more settings change what the host runs on. Both are off unless set.

| Setting | Effect |
|---|---|
| `LOADHOST_DB=postgres` | The host uses a Postgres database of its own in place of SQLite, and drops it when it stops. It takes the server from `SLIDEWORKS_TEST_POSTGRES` (a connection string), or starts and reuses a `postgres:18` container with Docker. The app's connection pool is Npgsql's default of 100. |
| `LOADHOST_SERVER_PREVIEWS=true` | Turns [server previews](self-hosting.md#server-previews) on. It needs `LOADHOST_DB=postgres`. The drawing pages come from the client bundle, so build the client first. |

With either one set, `seed.env` also has `AGENT_TOKEN`, an MCP access token of the deck's owner that lasts an hour, for
driving `try_page` while the load runs. The host does not remove an old `seed.env` when it starts, so delete it before you
reuse a `LOADHOST_DIR`, or your script can read the last host's join code.

The first run with `--owner-cookie` moves the presentation to the poll slide, and the arrival rule opens round 1. Later
runs reuse the open round; each run's results are counted from the round's answered count when it starts.

### By hand

1. Start the app, such as `dotnet run --project src/SlideWorks.WebApi` (it listens on `http://localhost:5510`).
2. In a browser, sign in, open a deck with a poll slide whose results setting is **live**, go live, and move to the poll
   slide so its round is open. Read the six-digit join code from the live chip.
3. Run:

   ```bash
   dotnet run -c Release --project src/SlideWorks.LoadTest -- --url http://localhost:5510 --code 123456 --voters 1000 --seconds 30
   ```

| Option | Default | Meaning |
|---|---|---|
| `--code` | required | The deck's join code. |
| `--url` | `http://localhost:5510` | The app's origin. |
| `--scenario` | `poll` | `poll` (the run described above) or `qa` (see "Q&A and reactions" below). |
| `--voters`, `--guests` | 100 | Guests to join and act. The two names are one option: give one. |
| `--questions` | 5 | `qa` only: questions the harness asks before the run, so the guests have some to upvote; 0 uses what the round holds. `poll` refuses it. |
| `--seconds` | 10 | The window the answers are spread over. |
| `--pick` | `random` | `random` picks one option per voter; or 0-based positions such as `1` or `0,2`. A poll only. |
| `--last` | off | Answer in this many seconds before the round's [time limit](#a-time-limit) runs out. A poll or question only, and not with `--seconds`, `--close-at` or `--then`. |
| `--quick` | none | A quick poll preset to start, answer and close (see [a quick poll](#a-quick-poll)). `qa` refuses it. |
| `--seed` | 1 | What a [question's](#a-question) random values are drawn from; a whole number, zero or more. A poll doesn't use it, and `qa` refuses it. |
| `--results-timeout` | 10 | Seconds a voter waits for the tally that includes its answer. |
| `--no-results` | off | Tallies are not expected (a poll whose results are not live, or a `qa` run that does not time them): the results check is skipped, in either scenario. |
| `--owner-cookie` | none | A `Cookie` header value for someone who can present the deck. With `--deck` and `--slide`, the harness joins the presentation as the presenter window does, moves it to the poll slide (which opens the round on arrival), and probes during the run (below). |
| `--deck`, `--slide` | none | The deck's id and the poll's 1-based slide number, with `--owner-cookie`. |
| `--hub-urls` | `--url` | Comma-separated origins of the same app; the voters' hub connections are spread over them, round robin. On loopback the app still sees every connection from 127.0.0.1. The load host prints them as `HUB_URLS` (127.0.0.1 to 127.0.0.8), because one client gets only its ephemeral port range per destination address and port (4,096 on this WSL host). |
| `--languages` | none | Comma-separated language codes, each given once, such as `en,th,ja` (anything else exits 2). Guest `i` reads in language `i mod n`: after `JoinAudience` it calls `SetLanguage` (the primary's code too) and sends `?language=` on its poll view and answer. A guest whose answer does not name the language it asked for is one error, `language: not offered` (a deck seeded without translations); a call that throws is `language: failed`. The table gains `languages en 334, th 333, ja 333` and `SetLanguage ms p95`; the JSON gains `languages` (code to guests) and `setLanguageP95Ms`. Neither is gated. The `qa` routes take no language, so qa guests only call `SetLanguage`. Without it the run is exactly as before. |
| `--screens`, `--slow-screen` | 0, none | Presenter's screens that receive `pollControl`, and one behind a link of that many kbit/s (see [the presenter's screens and actions](#the-presenters-screens-and-actions)). `qa` refuses these and the four below. |
| `--then` | none | What the presenter does after the answers: `reveal`, `close`, `answer`. |
| `--settle` | 2 | Seconds the presenter waits before each action of `--then`. |
| `--rounds` | 1 | How many rounds to answer and run `--then` on. |
| `--host-stats` | none | The load host's counter file (`LOADHOST_STATS`). |
| `--close-at` | none | Seconds into the answer window at which the presenter closes the poll; prints how long the close took and how many answers were acknowledged before and after it. |

It prints a table and then one JSON line (`writeP50Ms`, `writeP95Ms`, `writeP99Ms`, `resultsP95Ms`, `errors`,
`errorRate`, `dropped`, the counts, `gatePassed` and `gateFailures`), and exits 0 when the gate passed, 3 when it
failed, 1 when the poll was not open (or not live) or the app was unreachable, and 2 for a bad option.

Each voter holds a WebSocket and a cookie, so a run of 10,000 voters needs a raised open-file limit on the machine that runs
it (`ulimit -n 20000`) and on the app's.

## Gate

1,000 voters must pass: write p95 under 1 s, results p95 under 2 s, errors under 1%. The tool checks this itself after the
table and prints `GATE PASS` or `GATE FAIL` with each reason (`--last` [adds its own](#a-time-limit)), and exits non-zero on a fail. It prints the verdict for every
run, but only the 1,000-voter run is a gate (D8); results for 3,000 and 10,000 voters are measured and recorded, not gated.

A voter whose tally does not arrive within `--results-timeout` counts as one error (`results: timed out`) as well as a
results timeout, so the error-rate gate fails when more than 1% of voters never see a result, even if results p95 still
looks fine. A voter is still one error at most, and a timed-out voter is never also counted as dropped. The timeout count
stays in the table and the JSON (`resultsTimedOut`). This rule came after the recorded runs; every recorded run had 0
timeouts, so none of their numbers change. Forced check (2026-11-17, 50 voters, `--results-timeout 0.001`): 47 timed out,
`errors 47 (94.00 %), of which 0 dropped connections`, `47 results: timed out`, `GATE FAIL`, exit 3. That check ran before the `n/a` rule above; it printed `results ms p95 1` beside the 47 timeouts,
which is why the rule was added. Today the same run prints `n/a` and also fails on results.

A results p95 of `n/a` (no voter saw its tally, or more timed out than saw it) is a fail, because against the real tally publisher it means results
never arrived. It passes only with `--no-results`, for a run where tallies are not expected. Also run the poll's own measure (people who answered divided by guests joined when the poll closed) from
`docs/measures.md`.

The results time can read a little low when the harness handles the answers of an earlier commit group after those of a
later one, which can happen when thousands of voters share a few threads. The error is bounded by one pump interval
(500 ms), so treat a result near 2 s with that in mind.

## Results

Every run below measured the app at `main` 914f36b (the merge of PR #14; no app change since), with the harness and load host
at 1552a8c (the 3,000 and 10,000 reruns and the close runs at d2060b6, which adds `--hub-urls`; the same harness and host under the shas they had before a rebase, e6d4969 and f4cf1fb), from Release builds, the app in the load host with server GC (`DOTNET_gcServer=1`), on one machine: 16 cores,
Ubuntu 24.04 under WSL2, harness and app on the same host over loopback. Four other agents were building and testing on the
host at the time; each run held the test lock (`flock -w 900 /tmp/slideworks-test.lock`) so no other test ran during it,
but builds did. The load average (1 min) is given at the start and end of each run. Every run used `--owner-cookie`, so the
presenter probes ran during it (a presenter move every 2 s on the poll slide, plus a fresh player join and a fresh guest
join); the probes are their own connections and add nothing to the voters' numbers. All runs answered one open round on one
deck, so each run's results count from the answers already in it.

```bash
dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll --url http://127.0.0.1:5510 --code <code> \
  --voters 1000 --seconds 30 --owner-cookie "sw-test-user=<owner>" --deck <deck> --slide 2
```

| Date (UTC) | Build | Voters | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-17 10:52 | 914f36b | 1,000 | 30 | 7.8 | 5.2 | 8.6 | 16.8 | 480 | 0 of 1,000 (0 dropped) | 2.50 / 2.78 | pass |
| 2026-11-17 10:58 | 914f36b | 1,000 | 30 | 7.5 | 5.3 | 8.9 | 88.0 | 483 | 0 of 1,000 (0 dropped) | 3.60 / 1.85 | pass |
| 2026-11-17 11:01 | 914f36b | 1,000 | 30 | 5.2 | 5.5 | 31.6 | 64.1 | 484 | 0 of 1,000 (0 dropped) | 2.90 / 4.72 | pass |
| 2026-11-17 11:04 | 914f36b | 3,000 | 30 | 20.3 | 4.8 | 13.2 | 87.2 | 486 | 977 of 3,000 (977 dropped): the harness's machine, see below | 2.09 / 3.65 | measured, not a gate (harness failed) |
| 2026-11-17 11:06 | 914f36b | 10,000 | 30 | 10.0 | 5.2 | 9.0 | 18.0 | 484 | 7,974 of 10,000 (7,974 dropped): the harness's machine, see below | 2.26 / 1.26 | measured, not a gate (harness failed) |
| 2026-11-17 11:13 | 914f36b | 3,000 | 30 | 19.8 | 4.6 | 14.2 | 32.5 | 486 | 0 of 3,000 (0 dropped) | 1.05 / 1.02 | measured, not a gate |
| 2026-11-17 11:17 | 914f36b | 10,000 | 30 | 70.1 | 6.0 | 125.3 | 185.5 | 506 | 0 of 10,000 (0 dropped) | 6.27 / 6.08 | measured, not a gate |

The 1,000-voter gate passed three runs in a row with no change to the app. Every voter received its tally (1,000 received,
0 timed out, each run). Only the three 1,000-voter rows are the gate (D8); the 3,000 and 10,000 rows are measurements.

**How to read results p95.** The figures of 480 to 506 ms in the results column are the publisher's tick, not headroom.
The pump publishes a deck's tally at most twice a second, so an answer waits for the next tick: on average half a tick,
and a wait spread evenly over a 500 ms tick has a p95 of about 475 ms. Against that expected 475 ms, the rows up to
3,000 voters (480 to 486 ms) are 5 to 11 ms over, and the 10,000-voter rerun (506 ms) is about 31 ms over. Against the
500 ms tick itself, only the 10,000-voter rerun is over, by about 6 ms. Either way the excess, not the figure, is the
signal about the app, and it is small. Its error bar: the harness counts a voter's result as received at the first tally whose `answered` reaches
the count that includes its answer, which can read low by up to one publish interval (500 ms) when the harness handles
200s out of commit order. So a recorded results p95 is a measurement to within -500 ms / +0 ms of the true one.

### What these numbers do not show

- One host: the harness and the app shared the same 16 cores (WSL2), and four other agents were building on it at the
  time (load averages beside each row). A separate client machine would leave the app more CPU.
- Loopback only: no network latency, loss or jitter, no TLS, no proxy in front.
- No phones: the harness parses each event and does no rendering; a real phone's time to show a result is longer.
- One poll, live results, one deck, one open round per run; no other deck live at the same time.
- Answers spread evenly over a 30 s window, not the burst of the first seconds after a question appears. The close runs
  below are the only bursts measured (1,000 answers in 1 and 2 s).
- One harness address: the app saw every connection from 127.0.0.1 (see answer (e)).

3,000 and 10,000 are measured, not gated. The first runs of each failed on the harness's side, not the app's: every error
was `join: Cannot assign requested address (127.0.0.1:5510)`. This WSL host's ephemeral port range is 44620 to 48715
(4,096 ports), which caps the connections one client can hold to one address and port, and each voter holds a WebSocket
and opens a negotiate request; the voters that did join (2,023 and 2,026) all answered and got their tallies. The load
host now listens on 127.0.0.1 to 127.0.0.8 and the harness spreads the voters' hub connections over them (`--hub-urls`,
round robin; the poll's HTTP calls stay on `--url`). The reruns, on a fresh load host and a fresh round, joined everyone
with no error. The first thing that grows at 10,000 is the join itself: 10,000 joins took 70 s at 50 in flight (about 140
a second, against about 150 a second at 3,000), and write p95 rose from 14 ms to 125 ms. Results p95 at 10,000 was 506 ms,
past the 500 ms publish interval for the first time. Nothing failed at 10,000 on this host.

### What a presenter and a newcomer feel during a run

The presenter probes from the same runs, in milliseconds, as median / maximum of N samples. N is 3 or 4 before any
voter and with every voter connected, 14 or 15 in the answer window, 2 to 10 while joining (36 at 10,000). With so few
samples only the median and the maximum mean anything. "Step" is a presenter move on the poll slide (`UpdatePresentation`,
the deep-dive switch flipped), whose hub call runs SW-4's registry and its observers inline, the arrival observer's one
indexed read and SW-5's feed recompose among them. "Player" is a fresh owner connection's start plus `JoinPresentation`
as the audience window, the player's first join. "Guest" is a fresh guest's start, `JoinAudience` and poll view.

| Run | Before any voter: step / player / guest | Joining: step / player / guest | All connected: step / player / guest | Answer window: step / player / guest |
|---|---|---|---|---|
| 1,000 #1 | 4/4, 9/11, 12/13 | 70/171, 89/242, 87/363 | 15/18, 42/49, 69/73 | 10/19, 20/315, 19/318 |
| 1,000 #2 | 4/4, 11/53, 14/44 | 62/77, 37/53, 23/30 | 11/12, 24/28, 17/20 | 9/14, 15/175, 21/172 |
| 1,000 #3 | 4/12, 16/41, 37/57 | 49/72, 280/794, 24/152 | 17/23, 19/79, 55/59 | 9/204, 23/228, 26/252 |
| 3,000 | 5/10, 16/56, 24/144 | 81/116, 359/1014, 140/567 | 16/20, 50/52, 38/42 | 12/33, 187/496, 190/477 |
| 10,000 | 4/5, 14/14, 15/15 | 119/565, 383/1328, 332/1320 | 72/75, 120/129, 125/269 | 17/38, 443/875, 448/1361 |

### Questions from wave 1, answered by these runs

- **(a) Does a burst of answers starve a close?** Yes. Measured 2026-11-17 11:25 UTC on the same build, with
  `--close-at`, under the test lock:
  - 1,000 voters over 2 s, Close sent at 1 s: the close took 1,138 ms; 477 answers had been acknowledged when it was
    sent, and all 1,000 were counted in the round's final.
  - 1,000 voters over 1 s, Close sent at 0.5 s: 618 ms; 432 acknowledged when sent, all 1,000 counted.
  - The same close with no answers arriving: 8 ms.
  In both burst runs the close landed about 120 to 140 ms after the end of the window, that is after the last answer was
  sent. What follows from the code: the answer writer commits its next group as soon as the previous commit ends, and
  `Polls.CloseAsync` opens its own SQLite write transaction, so the close gets in only when the writer's queue is
  momentarily empty. What was not measured is a stream long enough to hold it off for longer. The bound in practice is
  SQLite's busy timeout: the app sets none (`Program.cs` opens the database with `Data Source=<path>` only, and no command
  timeout is configured), so Microsoft.Data.Sqlite's default of 30 seconds applies, after which the close would fail.

  **Known limit.** While answers keep arriving, a presenter's Close waits for a gap in them. Until the close commits, the
  poll stays visibly open on the big screen, the panel and the phones, and every answer that arrives before then is
  counted. Nothing is lost or counted twice (V5 holds). The fix is in `AnswerWriter.cs` and `Polls.cs`, which SW-9 is
  rewriting; it is raised on SW-9 (SW-351) and not made here. At the bound, as a reading of the code and not something a
  run showed: nothing in the app sets a busy timeout (`Program.cs:43`, `UseSqlite($"Data Source={dbPath}")`), so the
  provider's 30 s default applies; past it, beginning the close's transaction fails with a "database is locked" error,
  nothing handles it, and the presenter's Close call would most likely return a server error with the poll still open.
- **(b) What does a presenter move cost with 1,000 guests connected?** The step probe (a move on the poll slide, hub call
  to return, with the arrival observer's indexed read inline), median / maximum: 4 / 4 to 12 ms with no guests, 11 to 17
  / 12 to 23 ms with 1,000 connected and idle, 9 to 10 / 14 to 204 ms during the answers (14 or 15 samples). Median 16 ms
  at 3,000 and 72 ms at 10,000 connected (3 samples each). The runs do not separate the observer's read from the feed's
  recompose and its broadcast.
- **(c) Join and follow latency for guests during the answers?** A fresh guest's join (start, `JoinAudience`, poll view)
  during the 1,000-voter window, median / maximum of 15: 19 to 26 / 172 to 318 ms. 190 / 477 ms at 3,000 and 448 /
  1,361 ms at 10,000 (14 or 15 samples). Following, measured as each voter's own tally: results p95 480 to 486 ms up to
  3,000 and 506 ms at 10,000, read as the publisher's tick plus a few milliseconds (above). A presenter move's own
  audienceState was not timed at the guest (SW-353).
- **(d) Does SW-6 add measurably to the player's first join?** The player probe (start plus `JoinPresentation` as the
  audience window), median / maximum: 9 to 16 / 11 to 53 ms with no guests; 15 to 23 / 175 to 315 ms during the
  1,000-voter window; one 794 ms maximum while 1,000 were joining. It passed 1 s only while thousands were joining
  (maximum 1,014 ms of 9 samples at 3,000, 1,328 ms of 36 at 10,000). There was no deck without a poll to compare with,
  so SW-6's share is not isolated (SW-352); at 1,000 voters the first join stayed well under SW-230's one-second freeze
  on this host.
- **(e) Can the harness trip the join limiter?** No, and these runs could not have shown otherwise. The join limiter is
  keyed on the connection's remote address and is checked only by the hub's `JoinAudience`; the poll view and answer
  calls do not use it for a known code. Per address it counts two things: misses (a code that finds no session, at most
  10 a minute) and lookups in flight (at most 100). A successful lookup is never counted against the caller. Every voter
  used the valid code and the harness keeps at most 50 joins in flight, so a run of valid joins cannot trip it from one
  address or many. Joins per address: the app saw every connection from 127.0.0.1, in every run. The 3,000 and 10,000
  reruns spread the voters' hub connections round robin over the destinations 127.0.0.1 to 127.0.0.8 (375 and 1,250 to
  each), but on this host the kernel picks 127.0.0.1 as the source for every loopback destination (the local route
  `127.0.0.0/8 ... src 127.0.0.1`; checked by connecting to 127.0.0.5 and reading the peer address), so the limiter saw
  3,000 and 10,000 joins from one address. No run had a `too_many_attempts`. The runs therefore say nothing about a room of
  real phones behind one NAT that mistype codes: those misses do count, 10 a minute for the whole room.

The results p95 against the real tally publisher (SW-287) is the figure in every row above: the "answered includes my
answer" rule saw every voter's tally in every run, with no timeout.

## Q&A and reactions

`--scenario qa` plays an audience against the deck's Q&A round (SW-9, Q10) instead of a poll. `--scenario poll` is the
default and is the run described above, unchanged. The qa scenario needs a live deck with questions on; it does not need
`--owner-cookie`, `--deck`, `--slide` or `--close-at`, and refuses them (exit 2), as it refuses `--pick`. `--guests` is
`--voters` under its other name.

Each guest is a phone, as a voter is (cookie, hub connection, `JoinAudience`, joins at most 50 in flight). It then:

1. reads the questions (`GET /api/join/{code}/questions`) and picks up to three open questions that are not its own,
2. waits a random time inside `--seconds`, counted from when every guest has joined,
3. upvotes the three, one `PUT /api/join/{code}/questions/votes` each, carrying every pick so far and the revision the last
   200 returned,
4. taps ten reactions (`POST /api/join/{code}/reactions`), spread evenly over what is left of the window (the app refuses an
   eleventh tap within 5 s), and
5. waits, up to `--results-timeout` seconds from each upvote's 200, for a `questionTally` on its own connection whose `votes`
   for that question include it.

Before the run the harness asks `--questions` (default 5; 0 to use what the round already holds) questions of its own, each
from a guest that is not one of the run's, and reads the votes each open question has. A `questionTally` includes a guest's
upvote on question n once its `votes` for n reach the votes n had before the run plus the upvotes on n acknowledged up to and
including this one, the same rule as the poll's. The run stops with exit 1, before joining anyone, when there is no open Q&A
round, the deck's reactions are off, or there is no open question.

- **Write** is the time from sending a `PUT` or a tap to reading its response, for those that got a 200 or 204. The gated
  figure is one p95 over upvotes and taps together. Taps are 10 of a guest's 13 writes, so the table's `by kind` line and
  the JSON (`votePutP95Ms`, `tapP95Ms`) give the upvote PUT and the tap each its own p95: read the PUT's figure when
  diagnosing, as the combined one sits near the PUT's p79.
- **Tally** is the time from an upvote's 200 to the first matching `questionTally`. `--no-results` skips it, as it skips the
  poll's results time, for a run where tallies are not expected.
- **Errors** are as the poll's: one per guest at most, listed by kind (`vote: 429 too_many_votes`, `tap: 409 reactions_off`,
  `results: timed out`), and a guest that is refused stops acting.
- **Served** lists what each route answered and how often (`vote 200 x3000`). During SW-9's build the app served stubs or
  real services depending on what had landed; the run only has to complete, and this line says which it met.

The gate is the poll's, at 1,000 guests in 30 s: write p95 under 1 s, tally p95 under 2 s, errors under 1%. Run it by hand
against the load host (`HUB_URLS` as above):

```bash
dotnet src/SlideWorks.LoadTest/bin/Release/net10.0/SlideWorks.LoadTest.dll \
  --scenario qa --url $URL --hub-urls $HUB_URLS --code $CODE --guests 1000 --seconds 30
```

Run it on a round nobody else is using: another guest upvoting during the run makes the tally times read low.

The tally rule matches counts, not the guest's own vote (the app does not say whose vote it is), so it can read early but
never late: a tally published in the milliseconds between other guests' votes being applied and this guest's vote can
satisfy it before the guest's vote is in. A question asked after the run started (by another guest, or a presenter) has no
baseline, so its votes before the guest's count as 0: the same bias, and the run does not stop for it. The `tally ... received`
count (not the `served` line) is the proof that the real publisher ran.

### Results

| Date (UTC) | Build | Guests | Window (s) | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Tally p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-21 10:44 | 6f9df26 | 1,000 | 30 | 3.2 | 31 | 1,785 | 2,051 | 816 | 0 of 1,000 (0 dropped) | 1.51 / 7.25 | **fail** (write p95; first run on a freshly started app) |
| 2026-11-21 10:45 | 6f9df26 | 1,000 | 30 | 6.2 | 88 | 1,055 | 2,598 | 667 | 0 of 1,000 (0 dropped) | 7.95 / 8.02 | **fail** (write p95; started straight after run 1) |
| 2026-11-21 10:46 | 6f9df26 | 1,000 | 30 | 2.5 | 16 | 310 | 545 | 505 | 0 of 1,000 (0 dropped) | 5.33 / 4.14 | pass |
| 2026-11-21 10:48 | 6f9df26 | 1,000 | 30 | 2.5 | 15 | 404 | 567 | 517 | 0 of 1,000 (0 dropped) | 1.52 / 2.51 | pass |
| 2026-11-21 10:51 | 6f9df26 | 1,000 | 30 | 2.7 | 14 | 202 | 360 | 499 | 0 of 1,000 (0 dropped) | 1.22 / n/r | pass |
| 2026-11-21 10:54 | 6f9df26 + SW-670 baseline (no app change) | 1,000 | 30 | 4.8 | 19 | 265 | 606 | 490 | 0 of 1,000 (0 dropped) | 4.93 / n/r | pass (SW-670: first run on a freshly started app) |
| 2026-11-21 10:55 | same | 1,000 | 30 | 2.9 | 54 | 3,166 | 3,662 | 1,805 | 0 of 1,000 (0 dropped) | 6.70 / n/r | **fail** (SW-670: straight after the run above; another agent was building on the host, load average 9.4 a minute later) |
| 2026-11-21 10:56 | same, after a 100-guest 10 s warm-up | 1,000 | 30 | 3.8 | 13 | 207 | 465 | 490 | 0 of 1,000 (0 dropped) | 4.24 / n/r | pass |
| 2026-11-21 10:58 | same | 1,000 | 30 | 2.5 | 12 | 241 | 353 | 488 | 0 of 1,000 (0 dropped) | 4.24 / n/r | pass |
| 2026-11-21 10:58 | same | 1,000 | 30 | 2.4 | 13 | 253 | 375 | 493 | 0 of 1,000 (0 dropped) | 2.98 / 2.62 | pass |
| 2026-11-21 11:04 | 79ca1a8 | 1,000 | 30 | 4.3 | 14 | 289 | 503 | 489 | 0 of 1,000 (0 dropped) | 5.48 / n/r | pass (SW-670: cold, freshly started app) |
| 2026-11-21 11:04 | 79ca1a8 | 1,000 | 30 | 2.5 | 13 | 216 | 388 | 488 | 0 of 1,000 (0 dropped) | 6.56 / n/r | pass (straight after the cold run) |

Smoke run before these (same app, 50 guests, 10 s window): write p95 31 ms, tally p95 487 ms, 0 errors, pass.

How these were run (SW-341): `qa` scenario, `--guests 1000 --seconds 30 --questions 10` (so at least ten open questions
exist before the window; the rounds held 15, 25, 35, 45 and 55 open questions at the starts of runs 1 to 5, because all
five runs used one deck and round), against the seeded load host in Release with server GC, `--hub-urls` over 127.0.0.1 to
127.0.0.8, each run under `flock -w 900 /tmp/slideworks-test.lock`. Same host as above (16 cores, 7 GB RAM, Ubuntu 20.04 under
WSL2), harness and app on one machine over loopback, other agents active on the host. Every run served `vote 200 x3000`,
`tap 204 x10000`, `view 200 x1000`, with 3,000 tallies received and 0 timed out. The app's test host peaked at about
580 to 620 MB resident over runs 1 to 3 (sampled every 2 s, so approximate).

Reading it. The gate (write p95 under 1 s, tally p95 under 2 s, errors under 1%) held in the last three runs, which ran
back to back with no change in between. The first two runs failed on write p95 alone; tally p95 (500 to 816 ms) and
errors (0) were fine in every run. The slow writes were reactions: in run 1 the upvote PUT p95 was 786 ms and the tap p95
1,884 ms, against 120 to 166 ms and 222 to 419 ms in the passing runs. Run 1 was the first 1,000-guest load on a freshly started app;
run 2 began as run 1 ended, with the load average already at 8. No cause was measured, so none is claimed here: the
app was warming up in run 1, and the host was still busy from it in run 2. A tap does about four reads before it is counted
(seat, room, slide count, slide id), which is the first place to look. The tally p95 sits at the 500 ms pump interval, as

SW-670 (the two failures). Five more runs on a freshly started app with no app change, and two on 79ca1a8: the first run on a
cold app passed both times (write p95 265 and 289 ms), so a cold start alone does not breach the gate; a 100-guest 10 s
warm-up first changed nothing (207 ms). The one failure (3,166 ms, run 2 of the first batch, started straight after run 1)
fell while another agent's `dotnet build` ran on the same 7 GB host (load average 9.4 a minute later, against 3 to 5 in the
passing runs); SW-341's two failures also began at load averages of 1.5 to 8 with the host busy. A tap costs about fifteen
reads before it is counted (three for the code check, three and the join row for the seat, six for the room, two for the slide on
screen), so it has little headroom when the cores are shared. The one saving that
was safe to make was the slide on screen (a count and a lookup became one read, 79ca1a8); the room and seat reads are left as
they are, because serving them from memory would let a tap outlive the presenter turning reactions off. Cold-start warm-up
is not built: it was not the cause. Run the gate on a host with nothing else building.
the poll's did.

## Countdown timers

Not load tested; this is from reading the code. A countdown command causes one publish per language, as a slide move does. A phone that wakes while a countdown runs reads `GET /api/join/{code}` again, as it already did for a timed question.

## Spin the wheel

Not load tested; this is from reading the code. A spin is one change of state, sent once per language in use, as a slide move is. Nothing is sent when the wheel stops.

## Mixed languages

`--languages en,th,ja` against a load host seeded with `LOADHOST_LANGUAGES=th,ja` (see "Running it"). The gate is unchanged;
`SetLanguage` p95 is recorded, not gated.

| Date (UTC) | Build | Guests | Window (s) | Languages | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | SetLanguage p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-29 01:37 | 0fc9068f | 1,000 | 30 | en 334, th 333, ja 333 | 1.6 | 5.4 | 7.6 | 11.5 | 480 | 36 | 0 of 1,000 (0 dropped) | 1.26 / 1.92 | pass |
| 2026-11-29 01:38 | 0fc9068f | 1,000 | 30 | en 334, th 333, ja 333 | 1.6 | 5.4 | 7.1 | 19.1 | 476 | 28 | 0 of 1,000 (0 dropped) | 1.92 / 1.23 | pass |
| 2026-11-29 01:39 | 0fc9068f | 1,000 | 30 | en 334, th 333, ja 333 | 1.5 | 5.4 | 7.8 | 30.5 | 482 | 25 | 0 of 1,000 (0 dropped) | 1.23 / 0.65 | pass |

Recorded 29 Nov 2026 on the branch `feature/sw-886-translations-v2` at 0fc9068f (all of translations v2 built), in the same
way as the runs above: Release builds, the load host seeded with `LOADHOST_LANGUAGES=th,ja` and server GC, the poll scenario with
`--owner-cookie`, each run under the test lock, three runs back to back after a warm-up of 100 guests for 10 s
(`--languages en,th,ja`, 0 errors, write p95 90 ms, SetLanguage p95 52 ms, gate pass). Nothing else was building or testing:
the only other dotnet processes were the load host's own and an idle MSBuild node left by the build. Host: 16 cores, 7.6 GB
memory, Ubuntu 20.04 under WSL2, harness and app on the same host over loopback. All three runs passed the unchanged gate with
0 errors of any kind and every guest's tally received: write p95 7.1 to 7.8 ms, results p95 476 to 482 ms, and
`SetLanguage` p95 between 25 and 36 ms (warm-up 52 ms). These rows are not a like-for-like comparison with the
single-language rows above (write p95 8.6 to 31.6 ms, results p95 480 to 484 ms): those were recorded with four other agents
building on the host, and these on a quiet one (load average 1.3 to 1.9 at the start of each run). They show that a
three-language room passes the gate with room to spare, not what the languages cost.

## Server previews

What [server previews](self-hosting.md#server-previews) cost a live talk, and how long an agent's first preview takes with
the setting off and on. Recorded 24 Dec 2026 on one machine: 16 cores, 39 GB memory, Ubuntu 24.04 under WSL2.

The build was `feature/sw-1720-server-previews` at 560ac111, with the load host settings above, plus the fix for SW-1806,
which was not merged on that date. Without the fix the gate fails, with previews on or off: a guest's join could return
before the guest's row was saved, the poll view then answered `404 no_session`, and each such answer counted toward the
join-code limit. Two earlier 1,000-voter runs without it, on the same app code, ended in 1,000 errors of 1,000 (SQLite with
previews off, and Postgres with previews on but nothing drawing).

### A live talk while previews are drawn

One load host, on Postgres 18 on the same machine, with server previews on. The recorded poll run (1,000 voters over 30
s, with `--owner-cookie` and `--hub-urls`) ran six times, alternating: without previews, then with one agent calling
`try_page` in a loop with 12 slides. Every slide's text changed on every call, so each call drew all 12. The app and the
tool were Release builds, the app with server GC. As a warm-up before the first run, two `try_page` calls drew 12 slides
each and 100 voters ran for 10 s. Each run started 33 to 36 s after the one before ended. The runs held every slot of the
test lock. Idle database, cache and storage services of other projects, and a few idle background processes, stayed up.

| Time (UTC) | Run | Joined in (s) | Write p50 (ms) | Write p95 (ms) | Write p99 (ms) | Results p95 (ms) | Errors | Load avg start / end | Gate |
|---|---|---|---|---|---|---|---|---|---|
| 15:55 | 1 without | 3.9 | 14.2 | 25.5 | 37.0 | 478 | 0 of 1,000 (0 dropped) | 0.71 / 0.78 | pass |
| 15:56 | 1 with | 4.3 | 16.8 | 26.5 | 33.4 | 479 | 0 of 1,000 (0 dropped) | 0.57 / 3.61 | pass |
| 15:58 | 2 without | 4.0 | 13.5 | 19.9 | 24.4 | 481 | 0 of 1,000 (0 dropped) | 2.01 / 2.63 | pass |
| 15:59 | 2 with | 5.4 | 21.7 | 91.5 | 228.5 | 486 | 0 of 1,000 (0 dropped) | 1.67 / 3.48 | pass |
| 16:00 | 3 without | 5.5 | 13.5 | 21.7 | 28.2 | 481 | 0 of 1,000 (0 dropped) | 2.06 / 3.12 | pass |
| 16:02 | 3 with | 5.7 | 20.5 | 38.5 | 50.9 | 481 | 0 of 1,000 (0 dropped) | 2.06 / 3.36 | pass |

The gate passed in all three runs with previews. The second of them had a write p95 of 92 ms and a p99 of 229 ms, well
above the other two and still far under the 1 s limit. We don't know why.

CPU is in cores and memory in MB (PSS), sampled once a second from outside over the whole run of the tool, as average / peak.
The app ran inside the test host process. Chromium is all its processes together. The driver is the Node process Playwright
runs the browser through.

| Run | App CPU | App memory | Chromium CPU | Chromium memory | Driver CPU | Driver memory |
|---|---|---|---|---|---|---|
| 1 without | 0.70 / 5.28 | 502 / 554 | 0.00 / 0.00 | 190 / 190 | 0.00 / 0.00 | 178 / 178 |
| 1 with | 0.89 / 4.86 | 590 / 633 | 1.40 / 1.92 | 260 / 320 | 0.12 / 0.21 | 140 / 162 |
| 2 without | 0.72 / 5.29 | 604 / 638 | 0.00 / 0.01 | 192 / 192 | 0.00 / 0.00 | 170 / 170 |
| 2 with | 1.15 / 5.20 | 648 / 678 | 1.40 / 1.89 | 261 / 323 | 0.12 / 0.20 | 143 / 159 |
| 3 without | 0.90 / 5.82 | 579 / 709 | 0.00 / 0.00 | 193 / 193 | 0.00 / 0.00 | 178 / 178 |
| 3 with | 1.16 / 5.86 | 602 / 650 | 1.42 / 1.93 | 274 / 338 | 0.11 / 0.22 | 177 / 183 |

The whole machine used 2.2, 2.7 and 2.3 cores more with previews than without, in runs 1 to 3. The app, Chromium and the
driver account for 1.7, 1.9 and 1.8 of that. The rest was not split up; Postgres, the load tool and the looping client also
ran there.

A `try_page` call was in flight for the whole of every run with previews. The calls that overlapped each run, some of them
only partly:

| Run | Calls | Slides drawn by those calls | Seconds a call took | Refused, not drawn or failed |
|---|---|---|---|---|
| 1 with | 9 | 108 | 5.0 to 7.8 | 0 |
| 2 with | 8 | 96 | 5.2 to 8.8 | 0 |
| 3 with | 8 | 96 | 5.2 to 8.9 | 0 |

### The first preview

A script played the agent in a fresh container that had Node 22 and the system libraries Chromium needs, but no browser. It
previewed 12 slides, one of them with an image, then previewed them again with every slide changed. With the setting off it
saved the script `try_page` gives, installed Playwright and ran it, and the first run downloaded the browser. With the
setting on it called `try_page` for the steps, sent the image with `curl` and called `try_page` with the slides. Three fresh
containers for each setting, off and on alternating, against two load hosts on the same machine. All 12 runs drew 12 of 12
slides. Times are in seconds.

| Setting | Run | Container 1 | Container 2 | Container 3 |
|---|---|---|---|---|
| Off | first | 15.2 | 15.2 | 15.2 |
| Off | second | 2.3 | 2.3 | 2.4 |
| On | first | 5.8 | 4.9 | 4.9 |
| On | second | 4.9 | 4.8 | 4.8 |

The first preview was about 10 s faster with the setting on. The second was about 2.5 s slower: once the agent's computer has
a browser, it draws quickly. The server's browser was not yet running before container 1's first run with the setting on, so
that 5.8 s includes its start and the two 4.9 s do not.

Only two previews per container were measured. The times leave out the time the agent spends thinking, and any failed browser
install: the containers already had the system libraries, and every download worked. The browser download used the real
network, so its time depends on that. With the setting on, the 1.3 MB image upload and an answer of about 2 MB went over
loopback, which favours "on".

### What these numbers do not show

- One machine: the app, Chromium, Postgres, the load tool and the containers shared its 16 cores over loopback. A smaller
  server, or one that shares its cores with something else, may behave differently.
- Three runs a side, which is too few to say how much previews add to write time. The cause of the slow second run is
  unknown.
- The run without previews always came first in a pair. App memory drifted over the session, so its differences can't be put
  down to previews. The extra app CPU holds only within a pair: run 1 with previews (0.89) is below run 3 without (0.90).
- One agent previewing on one instance. Several agents queue for the same preview slot, which was not measured, and neither
  was a share card or PDF drawn at the same time.
- Slides from the sample deck with one image, a 1.3 MB PNG. Slides full of large pictures may cost more.
- The load runs had a warm server: the browser had started before the first run.
