using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Realtime;

// The presentation's countdown as guests get it (SW-614 C3, C8), and the restamp of everything timed in a guest's state.
public static class AudienceCountdowns
{
    // Null when there is nothing to show: no countdown, or one still waiting for Start on another slide while the slide on
    // screen has no timer. With a timer on screen it goes, without its label, so the phone's ring stands at the full time
    // and isn't taken as cleared. Built field by field, so the key, the chime and the set length never reach a guest.
    public static AudienceCountdown? Of(PresentationCountdown? countdown, Guid? currentSlideId, bool slideHasTimer)
    {
        if (countdown is null)
        {
            return null;
        }
        var here = countdown.Key == currentSlideId?.ToString("N");
        var readyElsewhere = !here && countdown.State == CountdownState.Ready;
        if (readyElsewhere && !slideHasTimer)
        {
            return null;
        }
        var label = readyElsewhere ? null : countdown.Label;
        return new AudienceCountdown(here, countdown.State, countdown.LimitMs, countdown.WarnMs, label, countdown.Clock, countdown.LeftMs);
    }

    // Moves the activity's times and the countdown's and the wheel's clocks to the moment of sending. closesAt is absolute,
    // so it stays. A spin with no time left is left off.
    public static AudienceState Restamp(AudienceState state, DateTimeOffset now)
        => state with
        {
            Activity = ActivityClocks.Restamp(state.Activity, now),
            Countdown = state.Countdown is { Clock: { } clock } countdown
                ? countdown with { Clock = RoundClocks.Restamp(clock, now) }
                : state.Countdown,
            Wheel = state.Wheel is { Spin: { } spin } wheel
                ? wheel with { Spin = StillSpinning(spin, now) }
                : state.Wheel,
        };

    private static WheelSpin? StillSpinning(WheelSpin spin, DateTimeOffset now)
        => now.ToUnixTimeMilliseconds() < spin.Clock.ClosesAt
            ? spin with { Clock = spin.Clock with { Now = now.ToUnixTimeMilliseconds() } }
            : null;
}
