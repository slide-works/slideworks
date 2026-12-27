namespace SlideWorks.WebApi.Features.Polls;

// What IRoundAnswerWriter.ReplaceAsync returns (SW-9 Q3), a closed set: the private constructor means only the cases below
// exist. Nothing is written for Stale, Closed or Late.
public abstract record RoundWrite
{
    private RoundWrite()
    {
    }

    // The answer committed: its picks, ascending, and its new revision. In a quiz round (SW-11 C8) it is the guest's first
    // answer, which this one may not be: then nothing was written for it. ElapsedMs is set only there.
    public sealed record Written(IReadOnlyList<int> Picks, int Revision, string? Text = null, int? ElapsedMs = null) : RoundWrite;

    // The round is open but the guest's revision was no longer the expected one when its group committed, which includes a
    // second answer from the same guest in one group.
    public sealed record Stale() : RoundWrite;

    // The round was not open when its group committed: closed, never opened, or unknown.
    public sealed record Closed() : RoundWrite;

    // The answer arrived after the round's time ran out, whether or not the round has closed yet.
    public sealed record Late() : RoundWrite;
}
