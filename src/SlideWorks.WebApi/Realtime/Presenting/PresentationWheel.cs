using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The wheel on screen as everyone who presents sees it (SW-623 C3). Off is every entry not on the wheel, and Picked the
// part of it that came off by being picked. Last is there from the start of a spin, and a client must not show it until
// the spin's time is up.
public sealed record PresentationWheel(
    string Key,
    int Total,
    int On,
    IReadOnlyList<int> Off,
    IReadOnlyList<int> Picked,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] WheelPick? Last,
    bool Stays,
    bool CanSpin,
    IReadOnlyList<string> Before,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] WheelSpin? Spin = null)
{
    // spunAtUtcMs is null for a wheel never spun. sinceSpin is how long ago that was and now the moment of sending.
    public static PresentationWheel From(string key, WheelState state, long? spunAtUtcMs, TimeSpan sinceSpin, DateTimeOffset now)
        => new(
            key,
            state.Total,
            state.Total - state.Off.Count,
            [.. state.Off.Select(mark => mark.Index)],
            [.. state.Off.Where(mark => mark.Picked).Select(mark => mark.Index)],
            state.Last,
            state.Stays,
            WheelRules.CanSpin(state),
            state.Before,
            SpinOf(state, spunAtUtcMs, sinceSpin, now.ToUnixTimeMilliseconds()));

    private static WheelSpin? SpinOf(WheelState state, long? spunAtUtcMs, TimeSpan sinceSpin, long nowMs)
        => spunAtUtcMs is { } id && WheelRules.IsSpinning(sinceSpin)
            ? new WheelSpin(
                id,
                new RoundClock(nowMs + WheelRules.SPIN_MS - (long)sinceSpin.TotalMilliseconds, WheelRules.SPIN_MS, nowMs),
                state.Land)
            : null;
}
