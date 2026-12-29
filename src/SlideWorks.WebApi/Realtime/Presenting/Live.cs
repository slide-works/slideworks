using SlideWorks.Core.Polls;

namespace SlideWorks.WebApi.Realtime.Presenting;

// One deck's state as one call sees it: the stored shape, the version it was read at, and the rules that change it. Touched
// only under the deck's lock (or read-only without it), by one call, then thrown away.
internal sealed class Live(TimeProvider clock, string podId, string deckId, StoredPresentation stored, long version)
{
    public string DeckId { get; } = deckId;

    public StoredPresentation Stored { get; } = stored;

    // The version the stored shape was read or last written at; the next write expects it.
    public long Version { get; private set; } = version;

    public long CreatedAtUtcMs => Stored.CreatedAt.UtcMs;

    public int? TalkMinutes
    {
        get => Stored.TalkMinutes;
        set => Stored.TalkMinutes = value;
    }

    public bool HasWindow => Stored.Entries.Any(e => e.Role is PresentationRole.Presenter or PresentationRole.Audience);

    // A successful write gave the stored state the version the store issued for it (not the old one plus one).
    public void Written(long version) => Version = version;

    public bool Expired(Instant now)
        => Stored.Entries.Count == 0 && Stored.IdleSince is { } idleSince && ElapsedSince(idleSince, now) >= Presentations.KEEP_IDLE;

    public TimeSpan Age(Instant now) => ElapsedSince(Stored.CreatedAt, now);

    public IEnumerable<string> PodIds() => Stored.Entries.Select(e => e.PodId).Distinct(StringComparer.Ordinal);

    // Drops every entry held by these pods, and control when its phone went with them. True when something was dropped.
    public bool DropPods(IReadOnlySet<string> dead, Instant now)
    {
        var kept = Stored.Entries.Where(e => !dead.Contains(e.PodId)).ToList();
        if (kept.Count == Stored.Entries.Count)
        {
            return false;
        }
        Stored.Entries = kept;
        ReleaseControlIfGone();
        if (Stored.Entries.Count == 0)
        {
            Stored.IdleSince = MarkAt(now);
        }
        return true;
    }

    public PresentationRole? RoleOf(string connectionId) => Stored.Entries.FirstOrDefault(e => e.ConnectionId == connectionId)?.Role;

    // The holder of control (D41): the clientId of a phone entry, and the name it was given. Null when nobody holds it.
    public PresentationControl Control() => new(DeckId, Stored.ControlClientId, Stored.ControlName);

    // Phones other than the holder are read-only; presenter and audience windows are never subject to control.
    public bool CanDrive(string connectionId)
    {
        var entry = Stored.Entries.FirstOrDefault(e => e.ConnectionId == connectionId);
        return entry != null && (entry.Role != PresentationRole.Phone || entry.ClientId == Stored.ControlClientId);
    }

    // Control is free again once the holder's entry is gone.
    public void ReleaseControlIfGone()
    {
        if (Stored.ControlClientId != null && !Stored.Entries.Any(e => e.Role == PresentationRole.Phone && e.ClientId == Stored.ControlClientId))
        {
            (Stored.ControlClientId, Stored.ControlName) = (null, null);
        }
    }

    // The phone behind this connection holds control when it takes it, or when nobody holds it or its clientId already does.
    public void Claim(string connectionId, string? name, bool take)
    {
        var entry = Stored.Entries.FirstOrDefault(e => e.ConnectionId == connectionId);
        if (entry == null || entry.Role != PresentationRole.Phone)
        {
            return;
        }
        if (take || Stored.ControlClientId == null || Stored.ControlClientId == entry.ClientId)
        {
            Stored.ControlClientId = entry.ClientId;
            Stored.ControlName = string.IsNullOrWhiteSpace(name) ? entry.Label : name.Trim();
        }
    }

    public bool Holds(string connectionId) => Stored.Entries.Any(e => e.ConnectionId == connectionId);

    // Adds this connection's entry, replacing one with the same clientId (in its place) and any other entry this
    // connection held. What the same window said of its sound passes to the new entry (SW-614 C7); a dropped connection
    // takes it, and the window says it again after it joins. Returns the other connections whose entry was replaced, so
    // they leave the group.
    public IReadOnlyList<string> Join(string connectionId, string clientId, PresentationRole role, string label)
    {
        var replaced = Stored.Entries.Where(e => e.ClientId == clientId || e.ConnectionId == connectionId).ToList();
        var before = replaced.FirstOrDefault(e => e.ClientId == clientId);
        var entry = new StoredEntry(connectionId, clientId, role, label, before?.Order ?? Stored.NextOrder++, podId, before?.SoundBlocked);
        Stored.Entries = [.. Stored.Entries.Where(e => !replaced.Contains(e)), entry];
        Stored.IdleSince = null;
        return replaced.Select(e => e.ConnectionId).Where(c => c != connectionId).Distinct().ToList();
    }

    public JoinMemento Remember() => new(Stored.Entries, Stored.ControlClientId, Stored.ControlName, Stored.IdleSince);

    // Puts back what Remember saw: the entries (so a replaced connection is a member again), control and the idle mark. A state
    // that had no entries and no idle mark is idle from now, so it still expires.
    public void Rollback(JoinMemento memento, Instant now)
    {
        Stored.Entries = memento.Entries;
        (Stored.ControlClientId, Stored.ControlName) = (memento.ControlClientId, memento.ControlName);
        Stored.IdleSince = memento.IdleSince ?? (memento.Entries.Count == 0 ? MarkAt(now) : null);
    }

    // Removes the entry this connection holds, if it still holds one. True when something was removed.
    public bool Leave(string connectionId, Instant now)
    {
        var kept = Stored.Entries.Where(e => e.ConnectionId != connectionId).ToList();
        if (kept.Count == Stored.Entries.Count)
        {
            return false;
        }
        Stored.Entries = kept;
        if (Stored.Entries.Count == 0)
        {
            Stored.IdleSince = MarkAt(now);
        }
        return true;
    }

    // What the window behind this connection says of its chime. False when it said the same before. It is not a move of
    // the talk, so Untouched stays.
    public bool ReportSound(string connectionId, bool blocked)
    {
        var entry = Stored.Entries.First(e => e.ConnectionId == connectionId);
        if (entry.SoundBlocked == blocked)
        {
            return false;
        }
        Stored.Entries = [.. Stored.Entries.Select(e => e == entry ? e with { SoundBlocked = blocked } : e)];
        return true;
    }

    public void Resume(PresentationResume resume, IReadOnlyList<int> steps, IReadOnlyList<DeckTimer> timers, Instant now)
    {
        (Stored.Slide, Stored.Step) = Clamp(resume.Slide, resume.Step, steps);
        Stored.Black = resume.Black;
        Stored.SkipDeepDives = resume.SkipDeepDives;
        Stored.Timer = resume.Timer.State;
        Stored.BankedMs = Stored.Timer == TimerState.NotStarted ? 0 : Math.Max(0, resume.Timer.ElapsedMs);
        Stored.RunningSince = MarkAt(now);
        Keep(CountdownRules.Resume(resume.Countdown, timers, Stored.Slide, MarkAt(now)));
    }

    // The presentation got to the slide it is on now. opening: this was the player's first move, to where it already was.
    public void Arrive(bool opening, IReadOnlyList<DeckTimer> timers, Instant now)
    {
        if (opening)
        {
            Keep(CountdownRules.Open(Stored.Countdown, Stored.CountdownUsed));
        }
        Keep(CountdownRules.Arrive(Stored.Countdown, Stored.CountdownUsed, timers, Stored.Slide, CountedFor(now), MarkAt(now)));
    }

    // False when the command has nothing to do, such as a button for a slide that is no longer the one it was drawn for.
    public bool Count(CountdownRequest request, IReadOnlyList<DeckTimer> timers, Instant now)
    {
        var result = CountdownRules.Apply(Stored.Countdown, Stored.CountdownUsed, timers, Stored.Slide, request, CountedFor(now), MarkAt(now));
        if (result.Changed)
        {
            Keep(result);
            Stored.Untouched = false;
        }
        return result.Changed;
    }

    // False when there is nothing for Go live to forget or end.
    public bool GoLive(IReadOnlyList<DeckTimer> timers, Instant now)
    {
        var result = CountdownRules.GoLive(Stored.Countdown, Stored.CountdownUsed, timers, Stored.Slide, CountedFor(now));
        Keep(result);
        return result.Changed;
    }

    // Entering a quiz slide lands on the step the quiz was left at, not the sent one (C7). Every client works out its next
    // position from the last state it was sent, so a move sent twice before the answer came back (a double press, a held
    // key, a second device) must not then take the quiz from there to the step the first one asked for: that would start the
    // quiz over, or show its winners. The price: for SAME_ENTRY a meant move that happens to send the same position (← back
    // to the step the first move asked for, when the quiz landed next to it) does nothing, and pressing again works. On
    // another pod the time is by the wall clock, so clock skew can lengthen or shorten it.
    //
    // Play again takes the room from the winners to the quiz's start without any client's move, so a move to the winners
    // sent before the client heard of it (a double press, a second device) must not, for SAME_ENTRY, take the room back.
    public void Move(PresentationUpdate update, IReadOnlyList<int> steps, Instant now, QuizEntry? entry = null)
    {
        var (slide, step) = Clamp(update.Slide, update.Step, steps);
        if (IsSentAgain(slide, step, now) || IsFromBeforeRestart(slide, step, now))
        {
            step = Stored.Step;
        }
        else if (entry?.Slide == slide)
        {
            // Another device may have got there since the entry was read: the room is then where it is.
            if (Stored.Slide == slide)
            {
                step = Stored.Step;
            }
            else
            {
                Stored.Entered = new EnteredMove(slide, step, MarkAt(now));
                step = Clamp(slide, entry.Step ?? step, steps).Step;
            }
        }
        else if ((slide, step) != (Stored.Slide, Stored.Step))
        {
            Stored.Entered = null;
        }
        if ((slide, step) != (Stored.Slide, Stored.Step) && Stored.Timer == TimerState.NotStarted)
        {
            Start(now);
        }
        (Stored.Slide, Stored.Step) = (slide, step);
        Stored.Black = update.Black;
        Stored.SkipDeepDives = update.SkipDeepDives;
        Stored.Untouched = false;
    }

    // Back to the current slide's first step, for a talk starting again on a quiz. It starts no timer.
    public void ToStepZero()
    {
        Stored.Step = 0;
        Stored.Entered = null;
    }

    // Play again: from the winners to the slide's first step. Entered stays, so the entering move sent again is still known.
    public void ToRestartedQuiz(IReadOnlyList<int> winners, Instant now)
    {
        Stored.Restarted = new RestartedQuiz(Stored.Slide, winners, MarkAt(now));
        Stored.Step = 0;
    }

    // pause stops a running timer; resume starts a paused or not-started one; reset goes back to 0 and notStarted.
    public void Time(TimerCommand command, Instant now)
    {
        Stored.Untouched = false;
        switch (command)
        {
            case TimerCommand.Pause when Stored.Timer == TimerState.Running:
                Stored.BankedMs = ElapsedMs(now);
                Stored.Timer = TimerState.Paused;
                break;
            case TimerCommand.Resume when Stored.Timer != TimerState.Running:
                Stored.RunningSince = MarkAt(now);
                Stored.Timer = TimerState.Running;
                break;
            case TimerCommand.Reset:
                Stored.BankedMs = 0;
                Stored.Timer = TimerState.NotStarted;
                break;
        }
    }

    public PresentationState Snapshot(Instant now) => new(
        DeckId,
        Stored.Epoch,
        Stored.Seq,
        Stored.Slide,
        Stored.Step,
        Stored.Black,
        Stored.SkipDeepDives,
        new PresentationTimer(Stored.Timer, ElapsedMs(now)),
        Stored.TalkMinutes,
        Stored.Entries.OrderBy(e => RoleOrder(e.Role)).ThenBy(e => e.Order).Select(e => new PresentationConnection(e.ClientId, e.Role, e.Label)).ToList(),
        CountdownNow(now));

    private PresentationCountdown? CountdownNow(Instant now)
    {
        if (Stored.Countdown is not { } countdown)
        {
            return null;
        }
        var left = CountdownRules.Left(countdown, CountedFor(now));
        var running = countdown.State == CountdownState.Running;
        return new PresentationCountdown(
            CountdownRules.Key(countdown.SlideId),
            countdown.State,
            countdown.LimitMs,
            countdown.SetMs,
            countdown.WarnMs,
            countdown.Label,
            countdown.Chime,
            running ? new RoundClock(now.UtcMs + left, (int)countdown.LimitMs, now.UtcMs) : null,
            running ? null : left,
            countdown.Chime && NoWindowCanChime());
    }

    // C7: a window says its sound is blocked and none says it works. A window that left took what it said with it.
    private bool NoWindowCanChime()
        => Stored.Entries.Any(e => e.SoundBlocked == true) && !Stored.Entries.Any(e => e.SoundBlocked == false);

    // How long since the countdown's mark: nothing without a countdown.
    private TimeSpan CountedFor(Instant now) => Stored.Countdown is { } countdown ? ElapsedSince(countdown.Since, now) : TimeSpan.Zero;

    private void Keep(CountdownRules.Result result) => (Stored.Countdown, Stored.CountdownUsed) = (result.Countdown, result.Used);

    private static int RoleOrder(PresentationRole role) => role switch
    {
        PresentationRole.Presenter => 0,
        PresentationRole.Audience => 1,
        _ => 2,
    };

    private bool IsSentAgain(int slide, int step, Instant now)
        => Stored.Entered is { } entered && (entered.Slide, entered.Step) == (slide, step)
            && ElapsedSince(entered.At, now) < Presentations.SAME_ENTRY;

    private bool IsFromBeforeRestart(int slide, int step, Instant now)
        => Stored.Restarted is { } restarted && restarted.Slide == slide && Stored.Slide == slide && restarted.Winners.Contains(step)
            && ElapsedSince(restarted.At, now) < Presentations.SAME_ENTRY;

    // Slide 1..N and step 0..that slide's steps, against the deck's current slides.
    private static (int Slide, int Step) Clamp(int slide, int step, IReadOnlyList<int> steps)
    {
        var clampedSlide = Math.Clamp(slide, 1, Math.Max(1, steps.Count));
        var maxStep = steps.Count == 0 ? 0 : Math.Max(0, steps[clampedSlide - 1]);
        return (clampedSlide, Math.Clamp(step, 0, maxStep));
    }

    private void Start(Instant now)
    {
        Stored.BankedMs = 0;
        Stored.RunningSince = MarkAt(now);
        Stored.Timer = TimerState.Running;
    }

    private Mark MarkAt(Instant now) => new(now.UtcMs, podId, now.Timestamp);

    private long ElapsedMs(Instant now)
        => Stored.Timer == TimerState.Running ? Stored.BankedMs + (long)ElapsedSince(Stored.RunningSince, now).TotalMilliseconds : Stored.BankedMs;

    // On the pod that wrote the mark: between monotonic timestamps. On any other pod: wall clock, which a step on either pod
    // moves (accepted: the timestamps of two processes cannot be compared).
    private TimeSpan ElapsedSince(Mark mark, Instant now)
        => mark.PodId == podId
            ? clock.GetElapsedTime(mark.Timestamp, now.Timestamp)
            : TimeSpan.FromMilliseconds(Math.Max(0, now.UtcMs - mark.UtcMs));
}
