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

## Locks a quiz takes

On Postgres the three database locks below are advisory locks held to the end of the transaction. SQLite lets one writer in at a time, so there they take nothing.

- `quiz-arrival:<deck id>`, held across instances while the quiz follows the presenter to a step. Taken before `poll:<deck id>`.
- `poll:<deck id>`, the deck's poll lock. Every change to a quiz round takes it first.
- `poll-round:<round id>`, taken under `poll:<deck id>` when time is added or a round closes, and by the answer writer.
- `quiz-names:<session id>` is a lock of its own: a batch of assigned names is written under it, and nothing else is taken while it is held.
