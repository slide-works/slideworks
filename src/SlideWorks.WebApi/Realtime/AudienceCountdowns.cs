using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Realtime;

// The presentation's countdown as guests get it (SW-614 C3, C8), and the restamp of everything timed in a guest's state.
public static class AudienceCountdowns
{
    // Null when there is nothing to show: no countdown, or one still waiting for Start on a slide that is not on screen.
    // Built field by field, so the key, the chime and the set length never reach a guest.
    public static AudienceCountdown? Of(PresentationCountdown? countdown, Guid? currentSlideId)
    {
        if (countdown is null)
        {
            return null;
        }
        var here = countdown.Key == currentSlideId?.ToString("N");
        if (!here && countdown.State == CountdownState.Ready)
        {
            return null;
        }
        return new AudienceCountdown(here, countdown.State, countdown.LimitMs, countdown.WarnMs, countdown.Label, countdown.Clock, countdown.LeftMs);
    }

    // Moves the activity's times and the countdown's clock to the moment of sending. closesAt is absolute, so it stays.
    public static AudienceState Restamp(AudienceState state, DateTimeOffset now)
        => state with
        {
            Activity = ActivityClocks.Restamp(state.Activity, now),
            Countdown = state.Countdown is { Clock: { } clock } countdown
                ? countdown with { Clock = RoundClocks.Restamp(clock, now) }
                : state.Countdown,
        };
}
