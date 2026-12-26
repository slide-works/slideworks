using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Polls;

// How a question's answer is written (SW-10 C2): the same batching writer as IRoundAnswerWriter, with the same group,
// locks and revision rules. Values are stored in the order given, never sorted, and the answer has no picks. Which values
// are an answer is the caller's to check first. A singleton.
public interface IRoundValuesWriter
{
    // As IRoundAnswerWriter.ReplaceAsync, with the answer's values in place of picks.
    Task<RoundWrite> ReplaceValuesAsync(PollRoundRef round, string guestId, IReadOnlyList<int> values, int expectedRevision, DateTimeOffset? arrived = null);
}
