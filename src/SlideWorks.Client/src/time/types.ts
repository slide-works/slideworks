// The clock of an open round with a time limit, mirroring RoundClock in SlideWorks.Core/Polls and
// src/contracts/screens/round-clock.json. It is on a record only while such a round is open, so without a limit there is
// no `clock` at all.

// As the server sends it: closesAt and now are Unix milliseconds by the server's clock, now being the moment of sending,
// and limitMs is the round's full time, any added time included.
export type SentClock = { closesAt: number; limitMs: number; now: number };

// As the client holds it. receivedAt is performance.now() when it arrived (received.ts), so time left is
// closesAt - now - (performance.now() - receivedAt), and no wall clock is read.
export type RoundClock = SentClock & { receivedAt: number };
