namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// One tool call's time: made at the start of the call, Left() is what remains of DrawLimits.CALL, never below zero.
public sealed class CallClock(TimeProvider time)
{
    private readonly long _start = time.GetTimestamp();

    public TimeSpan Left()
    {
        var left = DrawLimits.CALL - time.GetElapsedTime(_start);
        return left > TimeSpan.Zero ? left : TimeSpan.Zero;
    }
}
