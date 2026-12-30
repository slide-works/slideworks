# Testing races and time

Races and expiries are the bugs that reviews keep finding late. This page lists the tests to write up front and the
helpers that make them cheap. Every example is copied from a real file; open it for the whole test.

The .NET helpers live in `src/SlideWorks.WebApi.Tests/Support/Timing/` and are compiled into the acceptance project
too. `WallStepClock` needs `FakeTimeProvider`, so it is in `Support/ApiOnly/Timing/` and is for WebApi.Tests only.

## The three tiers (SQLite, Postgres, Postgres plus Redis)

The API runs on SQLite by default, on Postgres when `SLIDEWORKS_DB_CONNECTION` is set, and on several instances when
`SLIDEWORKS_REDIS_CONNECTION` is set too. The .NET tests run on each (`Support/Storage/TestDb.cs`):

| Tier | Run with | What each host gets |
| --- | --- | --- |
| SQLite (default) | nothing | its own SQLite file, copied from a migrated template |
| Postgres | `SLIDEWORKS_TEST_DB=postgres` | its own database, cloned from a migrated template in milliseconds |
| Postgres plus Redis | `SLIDEWORKS_TEST_DB=postgres SLIDEWORKS_TEST_REDIS=on` | the Postgres database, Redis under a channel prefix of its own, and a Postgres blob database on the same database |

Postgres and Redis come from Testcontainers (`postgres:18`, `redis:7.4`, reused across runs, so Docker must be running).
Point the tests at servers you already run with `SLIDEWORKS_TEST_POSTGRES` (an Npgsql connection string) and
`SLIDEWORKS_TEST_REDIS_URL` (`host:port`). A host that cannot reach Docker Hub tags its mirror's copy of those images to
the plain names; nothing org-specific is committed.

Test classes run in parallel, four at a time, and the tests inside a class run in order (`Parallelism.cs`). Put
`[NonParallelizable]` on a class that changes process-wide state or times the API under load. A test of the startup
migration overrides `StartsOnMigratedDatabase`, so its app starts with no SQLite file.

- A test that only means something on SQLite (it reads `sqlite_master`, opens the database file, pins SQLite's own
  behaviour) carries `[SqliteOnly("reason")]`; it is ignored on the other tiers. A test that needs Redis carries
  `[NeedsRedis]`; it is ignored unless the Redis tier is on.
- `TwoInstances` starts hosts A and B as two pods: one database, one Redis prefix and one blob database, each with its own
  data folder. It always runs on Postgres and Redis, whatever tier the run is on. `HubReceiver.StartAsync(pods.B.Factory, user)`
  connects to B's hub. Create data on A and read it on B through public routes.
- Run your own tests on SQLite. Run the Postgres or Redis tier yourself only when the change is specific to it. CI runs
  all three: the SQLite tier (`backend`), the whole API suite on Postgres (`backend-postgres`), the live areas on Postgres
  plus Redis (`backend-redis`), and the two-pod journeys (`acceptance-scaleout`).

## The interleaving checklist

For any session that has one request in flight (a hub join, a PUT, a re-read), write a test for each of these:

1. **A second user action while it is out.** Example: `PollAnswerLive.test.tsx`, "is sending while the PUT is out, and
   a tap meanwhile goes after it with the revision it returns".
2. **A push event while it is out.** Example: `JoinWhileMovingTests` (the presenter moves while a join is held).
3. **A read landing while it is out.** Example: `PollAnswerLive.test.tsx`, "applies only the newest read when two
   are out".

For a registry keyed by connection id, add a fourth: **a disconnect while a hub call is out**
(`GhostConnectionTests`, which holds the call with a `Gate` and waits with `DisconnectWatch` and `InvocationWatch`).

Hold the call with a deferred promise on the client, or with a `Gate` on the server. From
`src/SlideWorks.Client/src/polls/guest/PollAnswerLive.test.tsx`:

```tsx
    const out = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(out.promise);
    await render(pickOne());

    await act(async () => latest().toggle(1));
    expect(latest()).toMatchObject({ state: 'sending', picks: [1] });
    await act(async () => latest().toggle(3));
    expect(puts()).toHaveLength(1);
    expect(latest().picks).toEqual([3]);
```

## One test per invariant

Before the first push of a hook or registry with async sends, write its invariants down (one call out at a time, the
latest pick wins, nothing crosses a round, server state only moves forward) and give each one its own test, named for
the invariant. A test that checks several at once tells you nothing about which one broke. From
`src/SlideWorks.Client/src/polls/guest/PollAnswerLive.test.tsx` ("applies only the newest read when two are out"):

```tsx
    const first = deferred<GuestPollView>();
    const second = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const activity = pickOne({ roomSeesCounts: false });
    await render(activity);
    await render({ ...activity, roomSeesCounts: true });

    await act(async () => second.resolve(view({ mine: { picks: [1], revision: 2 } }, activity)));
    await act(async () => first.resolve(view({ mine: { picks: [0], revision: 1 } }, activity)));
```

## An expiry test for every time-bounded keep or mark

When a change adds anything that lasts "until N seconds pass" (a keep, a mark, a window), its first round of tests
includes the test where the time runs out. Step the clock past the bound; never sleep. From
`src/SlideWorks.WebApi.Tests/Presenting/GhostConnectionTests.cs`
(`JoinPresentation_WhenTheJoinOutlivesKeepClosed_ShouldNoLongerBeRefused`):

```csharp
        _gate.Arm(deck);
        _ = closing.JoinAsync(deck, "k-ghost");
        await _gate.EnteredAsync();
        await closing.DisposeAsync();
        await _disconnects.DisconnectedAsync(closingId);
        Clock.Advance(Presentations.KEEP_CLOSED);
        await pruner.DisposeAsync();
        await _disconnects.DisconnectedAsync(prunerId);
        _gate.Release();
        var outcome = await _invocations.FinishedAsync(closingId, "JoinPresentation");
```

## Bound the request rate under a failing server

When a change touches retry or re-read behaviour, test the rate, not only how many calls are in flight: make the
server fail, drive events with fake timers, and count the calls in a fixed span. From
`src/SlideWorks.Client/src/qa/guest/QuestionsLive.test.tsx` ("a failing GET under a stream of higher tallies and room
pushes reads at most 4 times in 10 seconds"; the `describe` calls `vi.useFakeTimers()`, and the test first makes every
read fail with `api.getQuestions.mockRejectedValue(failure)`):

```tsx
    for (let step = 1; step <= 20; step += 1) {
      await tick(500);
      await hub.push(higherTally(1 + Math.floor(step / 4)));
      if (step % 4 === 0)
        await render({ ...view.room, listRevision: view.room.listRevision + 1 + step / 4 });
    }

    // The first failure at 0.5 s, then one read per REREAD_RETRY_MS: 3.5 s, 6.5 s and 9.5 s.
    expect(api.getQuestions).toHaveBeenCalledTimes(4);
```

## Assert "no event" or "exactly N events" with a marker

`DeckEventsUntilMarker` subscribes to `IDeckEvents` for one deck. `BeforeMarkerAsync` publishes a marker
`DeckChanged`, reads until it arrives and returns the events before it. Assert on that list in the test. Never use
`TryRead` with a timeout: it passes when the event is merely slow. From
`src/SlideWorks.WebApi.Tests/Presenting/SetTalkLengthToolTests.cs`
(`SetTalkLength_WhenNotTheOwner_ShouldSayDeckNotFoundAndChangeNothing`, which expects none):

```csharp
        var deck = await DeckSeed.CreateDeckAsync(sam);
        using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

        (await SlideCalls.ErrorAsync(alex, "set_talk_length", new { deck, minutes })).ShouldBe("Deck not found");

        (await GetDeckAsync(sam, deck)).GetProperty("talk_minutes").ValueKind.ShouldBe(JsonValueKind.Null);
        (await DeckSeed.ActivityAsync(Client, deck)).Count.ShouldBe(1);
        (await events.BeforeMarkerAsync()).ShouldBeEmpty();
```

For exactly one event, the same file's first test asserts
`(await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>()` on the list instead.

## Open a race window with a Gate

A `Gate` holds one side of an operation at a named point until the test releases it. Wrap the real service in a
test-project decorator that calls `PassAsync`, and swap it in with `ConfigureTestServices`. Waits are bounded (AG0032),
and `TearDown` calls `Release` so nothing stays held. From `src/SlideWorks.WebApi.Tests/Presenting/GatedDeckAccess.cs`:

```csharp
    public async Task<bool> CanPresentAsync(string deckId, ICurrentActor actor)
    {
        await gate.PassAsync(deckId);
        return await inner.CanPresentAsync(deckId, actor);
    }
```

and its use in `src/SlideWorks.WebApi.Tests/Presenting/JoinWhileMovingTests.cs`:

```csharp
        _gate.Arm(deck);
        var join = audience.JoinAsync(deck, "k-audience", "audience");
        await _gate.EnteredAsync();
        var moved = await presenter.UpdateAsync(deck, 2, 0);
        _gate.Release();
        var joined = (await join).GetProperty("state");
```

Show the test failing with the window forced open before you trust it passing.

## Step the clock

Measure durations with `TimeProvider.GetTimestamp` and `GetElapsedTime`, never with wall time, and test both clocks.

- **WebApi.Tests:** the fixture's `Clock` is a `FakeTimeProvider`; `Clock.Advance` moves both clocks. To step the
  wall clock alone (NTP, a VM resuming), wrap it in `WallStepClock`. From
  `src/SlideWorks.WebApi.Tests/Presenting/PresentationWallClockTests.cs`, the swap:

  ```csharp
      protected override Action<IServiceCollection>? ConfigureTestServices => services => services
          .AddSingleton<TimeProvider>(new WallStepClock(Clock));

      private WallStepClock Wall => (WallStepClock)Factory.Services.GetRequiredService<TimeProvider>();

      private IPresentations Registry => Factory.Services.GetRequiredService<IPresentations>();
  ```

  and a test that steps both
  (`UpdatePresentation_WhenTheWallClockStepsForwardAfterTheTimerStarted_ShouldCountOnlyTheTimeThatPassed`):

  ```csharp
          var owner = await ConnectAsync(TestUser.Sam);
          await owner.JoinAsync(deck, "k-1");
          await owner.UpdateAsync(deck, 2, 0);

          Clock.Advance(TimeSpan.FromSeconds(30));
          Wall.StepWall(TimeSpan.FromMinutes(5));
          var state = await owner.UpdateAsync(deck, 3, 0);

          var timer = state.GetProperty("timer");
          (timer.GetProperty("state").GetString(), timer.GetProperty("elapsedMs").GetInt64()).ShouldBe(("running", 30000L));
  ```

- **Acceptance journeys:** the app is shared and runs on real time, so it uses `StepClock` (the real clock plus
  offsets) as `AcceptanceApp.Clock`. A journey that steps it resets it in `TearDown`. From
  `src/SlideWorks.AcceptanceTests/Journeys/TimingSeamJourneyTests.cs`, a rate limit refuses and the clock steps past
  its window:

  ```csharp
          refused.ShouldBeTrue($"registration should be refused within {RegistrationLimiter.PER_MINUTE + 1} calls");

          AcceptanceApp.Clock.Advance(PAST_THE_WINDOW);

          using var again = await RegisterAsync(http);
          again.StatusCode.ShouldBe(HttpStatusCode.Created, await again.Content.ReadAsStringAsync());
      }
  ```

  Resetting the clock does not undo what the app kept while it was stepped. The OAuth registration limit keeps a
  window per caller address, every journey calls from 127.0.0.1, and a window opened 61 s ahead would cap every journey
  after it for about two real minutes. So that journey's `TearDown` steps past every window and lets the limiter's own
  sweep drop them before it resets, and the next journey in the class registers a whole window to prove it:

  ```csharp
      [TearDown]
      public void ResetSeams()
      {
          AcceptanceApp.Clock.Advance(PAST_EVERY_WINDOW);
          AcceptanceApp.Services.GetRequiredService<RegistrationLimiter>().TryAcquire(NO_JOURNEY, out _);
          AcceptanceApp.ResetSeams();
      }
  ```

  `AcceptanceApp.Hubs` aborts every hub connection from the server, to drive a reconnect without a Playwright
  WebSocket route. Wait for the reopen under the person's own key, so another connection can't satisfy it:

  ```csharp
          var samOpened = HubAborts.OpenedBy(TestUser.Sam.Email);
          var opened = AcceptanceApp.Hubs.Opens.CallsFor(samOpened);

          AcceptanceApp.Hubs.AbortAll().ShouldBeGreaterThan(0, "the presenter window should have a hub connection to abort");
          await AcceptanceApp.Hubs.Opens.WhenCalledAsync(samOpened, opened + 1, TimeSpan.FromSeconds(30));
  ```

  `AgentSeed` registers OAuth clients through the container, so it is not rate-limited.
