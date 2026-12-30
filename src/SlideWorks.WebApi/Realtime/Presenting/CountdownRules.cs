using System.Globalization;
using SlideWorks.Core.Slides;

namespace SlideWorks.WebApi.Realtime.Presenting;

// What happens to a presentation's one countdown (SW-614 C4). Pure: the caller gives the countdown, the ids of the slides
// whose timer has run or was cleared, the deck's live slides in order, the slide on screen (1-based), how long the
// countdown has run since its mark and the mark to stamp a change with.
internal static class CountdownRules
{
    private const long SECOND_MS = 1000;

    private const long MINUTE_MS = 60 * SECOND_MS;

    private const long MAX_MS = 9 * 60 * MINUTE_MS;

    private const int MAX_LABEL_LENGTH = 24;

    private const int MAX_LABEL_UNITS = 4 * MAX_LABEL_LENGTH;

    public static string Key(Guid slideId) => slideId.ToString("N");

    // The time left, never below 0: a countdown that is up stays running.
    public static long Left(StoredCountdown countdown, TimeSpan elapsed)
        => countdown.State == CountdownState.Running ? Math.Max(0, countdown.LeftMs - (long)elapsed.TotalMilliseconds) : countdown.LeftMs;

    // The presentation got to another slide: one that is up elsewhere ends, and the slide's own timer takes over unless
    // the countdown is its own or another slide's still has time to count.
    public static Result Arrive(
        StoredCountdown? countdown,
        IReadOnlyList<Guid> used,
        IReadOnlyList<DeckTimer> timers,
        int slide,
        TimeSpan elapsed,
        Mark now)
    {
        var arrived = timers.ElementAtOrDefault(slide - 1);
        var current = countdown is not null && countdown.SlideId != arrived?.SlideId && Left(countdown, elapsed) == 0 ? null : countdown;
        if (arrived?.Timer is not null
            && (current is null || (current.State == CountdownState.Ready && current.SlideId != arrived.SlideId)))
        {
            var runs = arrived.Timer.Start == SlideTimerStart.OnArrival && !used.Contains(arrived.SlideId);
            current = New(arrived, runs ? CountdownState.Running : CountdownState.Ready, now);
            used = runs ? With(used, arrived.SlideId) : used;
        }
        return new Result(current, used, current != countdown);
    }

    // The player's first move says it was already on that slide: the countdown made for slide 1 ends as if never there.
    public static Result Open(StoredCountdown? countdown, IReadOnlyList<Guid> used)
        => countdown is null
            ? new Result(null, used, false)
            : new Result(null, [.. used.Where(id => id != countdown.SlideId)], true);

    public static Result Apply(
        StoredCountdown? countdown,
        IReadOnlyList<Guid> used,
        IReadOnlyList<DeckTimer> timers,
        int slide,
        CountdownRequest request,
        TimeSpan elapsed,
        Mark now)
    {
        var unchanged = new Result(countdown, used, false);
        var own = countdown is not null && Key(countdown.SlideId) == request.Key ? countdown : null;
        // The slide on screen, when the button was for it and it has a timer.
        var screen = timers.ElementAtOrDefault(slide - 1) is { Timer: not null } shown && Key(shown.SlideId) == request.Key ? shown : null;
        switch (request.Command)
        {
            case CountdownCommand.Replace:
                return screen is not null && countdown is not null && countdown.SlideId != screen.SlideId
                    ? new Result(New(screen, CountdownState.Running, now), With(used, screen.SlideId), true)
                    : unchanged;
            case CountdownCommand.Clear:
                return own is not null ? new Result(null, With(used, own.SlideId), true) : unchanged;
        }
        var target = own;
        if (target is null && screen is not null && countdown is null or { State: CountdownState.Ready }
            && request.Command is CountdownCommand.Start or CountdownCommand.Add or CountdownCommand.Subtract or CountdownCommand.Reset)
        {
            target = New(screen, CountdownState.Ready, now);
        }
        var after = target is null ? null : Change(target, request.Command, timers, elapsed, now);
        if (after is null || after == countdown)
        {
            return unchanged;
        }
        return new Result(after, after.State == CountdownState.Running ? With(used, after.SlideId) : used, true);
    }

    // The talk goes live: timers used in a rehearsal count as new, except on the slide on screen and on the slide of a
    // countdown that goes on (one with time still to count), and only a countdown of the slide on screen, or one that goes
    // on, stays (D9).
    public static Result GoLive(
        StoredCountdown? countdown,
        IReadOnlyList<Guid> used,
        IReadOnlyList<DeckTimer> timers,
        int slide,
        TimeSpan elapsed)
    {
        var shown = timers.ElementAtOrDefault(slide - 1)?.SlideId;
        var goingOn = countdown is { State: not CountdownState.Ready } && Left(countdown, elapsed) > 0 ? countdown.SlideId : (Guid?)null;
        var stays = countdown is not null && (countdown.SlideId == shown || goingOn is not null);
        var kept = used.Where(id => id == shown || id == goingOn).ToList();
        return new Result(stays ? countdown : null, kept, (countdown is not null && !stays) || kept.Count != used.Count);
    }

    // The countdown a client last saw, for a server that has no state. Its leftMs is the time left now. The slide on
    // screen and the countdown's slide count as used, so nothing starts by itself; in a deck with no timer the slide on
    // screen does not, so that Go live has nothing to forget. A countdown of a slide that is not in the deck, or one
    // without a time or a known state, is dropped.
    public static Result Resume(PresentationCountdown? sent, IReadOnlyList<DeckTimer> timers, int slide, Mark now)
    {
        IReadOnlyList<Guid> used = timers.Any(t => t.Timer is not null) && timers.ElementAtOrDefault(slide - 1) is { } shown
            ? [shown.SlideId]
            : [];
        if (sent is not { LeftMs: { } left } || !Enum.IsDefined(sent.State)
            || timers.FirstOrDefault(t => Key(t.SlideId) == sent.Key) is not { } own)
        {
            return new Result(null, used, used.Count > 0);
        }
        var countdown = new StoredCountdown(
            own.SlideId, sent.State, Clamp(left), now, Clamp(sent.LimitMs), Clamp(sent.SetMs), Clamp(sent.WarnMs), Cut(sent.Label), sent.Chime);
        return new Result(countdown, With(used, own.SlideId), true);
    }

    // Null when the command has nothing to do.
    private static StoredCountdown? Change(
        StoredCountdown countdown,
        CountdownCommand command,
        IReadOnlyList<DeckTimer> timers,
        TimeSpan elapsed,
        Mark now)
    {
        var left = Left(countdown, elapsed);
        var ready = countdown.State == CountdownState.Ready;
        return command switch
        {
            CountdownCommand.Start when countdown.State != CountdownState.Running
                => countdown with { State = CountdownState.Running, LeftMs = left, Since = now },
            CountdownCommand.Pause when countdown.State == CountdownState.Running && left > 0
                => countdown with { State = CountdownState.Paused, LeftMs = left, Since = now },
            CountdownCommand.Add when left + MINUTE_MS <= MAX_MS => countdown with
            {
                State = left == 0 && !ready ? CountdownState.Running : countdown.State,
                LeftMs = left + MINUTE_MS,
                Since = now,
                LimitMs = ready ? left + MINUTE_MS : Math.Min(MAX_MS, Math.Max(countdown.LimitMs + MINUTE_MS, left + MINUTE_MS)),
            },
            CountdownCommand.Subtract when left > MINUTE_MS => countdown with
            {
                LeftMs = left - MINUTE_MS,
                Since = now,
                LimitMs = ready ? left - MINUTE_MS : Math.Max(MINUTE_MS, Math.Max(left - MINUTE_MS, countdown.LimitMs - MINUTE_MS)),
            },
            CountdownCommand.Reset => Reset(countdown, timers.FirstOrDefault(t => t.SlideId == countdown.SlideId)?.Timer),
            _ => null,
        };
    }

    // Ready at full length: the slide's timer as the deck has it now, or the length it was given when it has none.
    private static StoredCountdown Reset(StoredCountdown countdown, SlideTimer? timer)
    {
        var length = timer is null ? countdown.SetMs : timer.Seconds * SECOND_MS;
        var reset = countdown with { State = CountdownState.Ready, LeftMs = length, LimitMs = length, SetMs = length };
        return timer is null ? reset : reset with { WarnMs = timer.WarnSeconds * SECOND_MS, Label = timer.Label, Chime = timer.Chime };
    }

    private static StoredCountdown New(DeckTimer slide, CountdownState state, Mark now)
    {
        var timer = slide.Timer!;
        var length = timer.Seconds * SECOND_MS;
        return new StoredCountdown(
            slide.SlideId, state, length, now, length, length, timer.WarnSeconds * SECOND_MS, timer.Label, timer.Chime);
    }

    private static IReadOnlyList<Guid> With(IReadOnlyList<Guid> used, Guid slideId) => used.Contains(slideId) ? used : [.. used, slideId];

    private static long Clamp(long ms) => Math.Clamp(ms, 0, MAX_MS);

    // To 24 characters, counted as a text slot counts them.
    private static string? Cut(string? label)
    {
        if (label is null)
        {
            return null;
        }
        var starts = StringInfo.ParseCombiningCharacters(label);
        var end = Math.Min(starts.Length > MAX_LABEL_LENGTH ? starts[MAX_LABEL_LENGTH] : label.Length, MAX_LABEL_UNITS);
        if (end == label.Length)
        {
            return label;
        }
        return label[..(char.IsHighSurrogate(label[end - 1]) ? end - 1 : end)];
    }

    // The countdown and used slides afterwards, and whether either differs from what was given.
    internal sealed record Result(StoredCountdown? Countdown, IReadOnlyList<Guid> Used, bool Changed);
}
