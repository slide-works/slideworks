using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Polls;

// Each round's tally, counted from the database when it is read (D18). The answer writer calls ApplyAsync only after its commit,
// possibly on another pod than the one that publishes. A singleton: a call that needs the database opens its own scope.
public interface IPollTallies
{
    // One guest's answer changed and the commit that wrote it is done. The arguments say what changed and are not added to
    // anything: the tally is counted from the rows. Every Changed handler on this pod is awaited in order, so a handler must
    // only note the change (the pump marks the deck dirty) and return, never publish inline.
    Task ApplyAsync(PollRoundRef round, IReadOnlyList<int> oldPicks, IReadOnlyList<int> newPicks, bool hadText = false, bool hasText = false);

    // The round's tally counted from its answer rows now, with one count per option for optionCount options (zero for an option
    // added since the last answer). Read only while the round is open: a closed round's result is its Final snapshot, which
    // IPolls.ControlAsync returns.
    Task<PollCounts> ReadAsync(string roundId, int optionCount);

    // Calls handler with the round after each change ApplyAsync makes, until the subscription is disposed.
    IDisposable Changed(Func<PollRoundRef, Task> handler);
}
