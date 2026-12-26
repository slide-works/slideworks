using System.Linq.Expressions;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Polls;

// A round without its Final, for a guest's reads: a grid's Final can be over 100 KB and every phone reads at once. What a
// phone needs of a Final comes from ClosedRounds. Not a PollRound, so that it can't be saved back.
public sealed record RoundState(
    Guid Id, Guid PollId, int Number, DateTimeOffset? OpenedAt, DateTimeOffset? ClosedAt, DateTimeOffset? RevealedAt, DateTimeOffset? AnswerShownAt, string? Shape,
    int? LimitMs, DateTimeOffset? ClosesAt)
{
    public static readonly Expression<Func<PollRound, RoundState>> Columns = round => new RoundState(
        round.Id, round.PollId, round.Number, round.OpenedAt, round.ClosedAt, round.RevealedAt, round.AnswerShownAt, round.Shape, round.LimitMs, round.ClosesAt);
}
