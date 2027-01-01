# Realtime

Live updates go over one SignalR hub (WebSockets, with Server-Sent Events and long polling as fallbacks):

```
publisher → IDeckEvents (in-process bus) → DeckEventsRelay → DeckHub group "deck:<id>" → subscribeToDeck → screen
```

- Server: `src/SlideWorks.WebApi/Realtime/`. `DeckHub` at `/hubs/deck` (WebSockets, with Server-Sent Events and long polling as fallbacks) has `JoinDeck(deckId)` and `LeaveDeck(deckId)` and sends `deckEvent` messages. For the audience it has `JoinAudience(code)` and `LeaveAudience(code)` for guests (group `audience:{deckId}`) and `WatchAudience(deckId)` for the owner (group `audience-watch:{deckId}`), and sends `audienceEvent` messages. Deck events are records deriving from `DeckEvent`, serialised with a `type` discriminator. Publish with `IDeckEvents.PublishAsync`; delivery is off the request and in order. Audience events derive from `AudienceEvent` and go through `IAudienceEvents` and `AudienceEventsRelay`.
- Client: `src/SlideWorks.Client/src/realtime/`. `subscribeToDeck` connects, joins, rejoins after a reconnect and retries the first connect with back-off; `useDeckRealtime(deckId, onEvent)` wraps it for a screen. `deckEvents.ts` mirrors the event types.
- Auth: anyone may connect, so a viewer of a deck shared by link can follow it without signing in. The session cookie identifies a signed-in person, and `JoinDeck` refuses a deck the caller can't view. The cross-site write guard refuses a negotiate or connect that carries another site's `Origin`.
- One instance by default: the bus is in memory and SignalR keeps groups in the process. With Postgres, Redis and a shared blob store set, you can run more than one instance: Redis holds the live-talk state and carries the SignalR backplane. See [Running more than one instance](self-hosting.md#running-more-than-one-instance).

## Countdown

The presentation holds at most one [countdown](presenting.md#countdown-timers), and nothing happens on the server at zero: each screen works out that time is up.

- `SetCountdown(deckId, {command, key})` is `start`, `pause`, `add`, `subtract`, `reset`, `clear` or `replace`, where `key` names the slide the button was for. A stale button changes and sends nothing. A connection that hasn't joined is refused, as is a phone without control.
- `ReportCountdownSound(deckId, blocked)` is how a big screen says its browser blocks the chime. The report goes when the window's connection drops, and the window says it again after each join.
- `countdown` is on `presentationState` and, while the deck is live, on the guests' `audienceState`, which carries no slide key or settings. While it runs it has a clock (`closesAt`, `limitMs`, `now`, by the server's clock), restamped as it is sent to a guest; otherwise `leftMs`.

## Wheel

The presentation keeps each [wheel](presenting.md#spin-the-wheel)'s picks by slide. The server makes every pick, and it sends nothing when the wheel stops: each screen works that out from the spin's clock.

- `SetWheel(deckId, {command, key, index?})` is `spin`, `keepIn`, `takeOff`, `putBack` or `reset`, and returns the presentation's state. `key` names the wheel the button was for. `index` is the entry for `takeOff` and `putBack`; `takeOff` without one takes off the last pick. A connection that hasn't joined is refused, as is a phone without control, and so is a request whose `command` isn't one of the five.
- A command for a wheel that isn't on screen, or one with nothing to change (any command while the wheel turns), returns the state and sends nothing.
- A move with `UpdatePresentation` that takes a wheel with no result from step 0 to step 1 spins it.
- `wheel` is on `presentationState` while the slide on screen is a wheel, and on the guests' `audienceState` while the deck is also live. It has `key`, `total` (the slide's entries), `on` (how many are on the wheel), `off` and `picked` (indexes into those entries: the ones not on the wheel, and those of them that came off by being picked), `last` (`index` and `name`), `stays`, `canSpin` and `before` (earlier picked names, newest first). The guests' one has no `key`, `picked`, `stays` or `canSpin`.
- While a wheel turns it has a `spin`: `id`, which is new for each spin, `clock` (`closesAt`, `limitMs`, `now`, by the server's clock, restamped as it is sent to a guest) and `land`, where in the slice it stops. `last` is there from the start of the spin, so a screen holds it back until the time is up.
- The owner's player with no live talk calls `POST /api/decks/{id}/wheels/{key}/spin` instead. The server picks from what the page sends and stores nothing.

## Locks a quiz takes

On Postgres the three database locks below are advisory locks held to the end of the transaction. SQLite lets one writer in at a time, so there they take nothing.

- `quiz-arrival:<deck id>`, held across instances while the quiz follows the presenter to a step. Taken before `poll:<deck id>`.
- `poll:<deck id>`, the deck's poll lock. Every change to a quiz round takes it first.
- `poll-round:<round id>`, taken under `poll:<deck id>` when time is added or a round closes, and by the answer writer.
- `quiz-names:<session id>` is a lock of its own: a batch of assigned names is written under it, and nothing else is taken while it is held.
