namespace SlideWorks.WebApi.Realtime.Presenting;

// What one live deck keeps in ILiveStore under present:<deck id> (C9): everything every pod needs to serve a presentation.
// Written only under lock present:<deck id>, with CompareAndSetAsync on the version read. Durations are measured from a Mark
// (see there), never from a bare timestamp, because a monotonic timestamp means nothing on another pod.
internal sealed class StoredPresentation
{
    public string Epoch { get; set; } = "";

    public long Seq { get; set; }

    public int Slide { get; set; } = 1;

    public int Step { get; set; }

    public bool Black { get; set; }

    public bool SkipDeepDives { get; set; }

    public TimerState Timer { get; set; } = TimerState.NotStarted;

    public long BankedMs { get; set; }

    public Mark RunningSince { get; set; } = new(0, "", 0);

    public int? TalkMinutes { get; set; }

    public StoredCountdown? Countdown { get; set; }

    // The ids of slides whose timer has run or was cleared (SW-614 C4).
    public IReadOnlyList<Guid> CountdownUsed { get; set; } = [];

    // True from a creation without a resume until the first move or timer, countdown or wheel command is accepted: only then does
    // a move that says it is the player's opening one end the countdown the creation made (SW-614 C4).
    public bool Untouched { get; set; }

    // Each wheel slide's picks, kept as long as the presentation lives (SW-623 C4). Empty when an older server wrote the state.
    public IReadOnlyList<StoredWheel> Wheels { get; set; } = [];

    // The wheel slide the room is on, so a state is sent without reading the deck. Null on any other slide.
    public Guid? WheelOnScreen { get; set; }

    public IReadOnlyList<StoredEntry> Entries { get; set; } = [];

    public long NextOrder { get; set; }

    public string? ControlClientId { get; set; }

    public string? ControlName { get; set; }

    public Mark? IdleSince { get; set; }

    // The move that entered the quiz slide the presenter is on, while nothing has moved since. Null otherwise.
    public EnteredMove? Entered { get; set; }

    // The last Play again that moved this presentation. Read for Presentations.SAME_ENTRY after it only.
    public RestartedQuiz? Restarted { get; set; }

    // True on the marker an expiry leaves in place of the state (short TTL): the deck has no state, but the key's version
    // still fences a holder whose lease lapsed. Nothing reads it as a presentation.
    public bool Ended { get; set; }

    public Mark CreatedAt { get; set; } = new(0, "", 0);

    // A deck's first state: slide 1, step 0, timer notStarted, no connections, idle from the moment it is made.
    public static StoredPresentation CreateFor(string epoch, int? talkMinutes, string podId, Instant now)
    {
        var mark = new Mark(now.UtcMs, podId, now.Timestamp);
        return new StoredPresentation { Epoch = epoch, TalkMinutes = talkMinutes, RunningSince = mark, IdleSince = mark, CreatedAt = mark };
    }
}
