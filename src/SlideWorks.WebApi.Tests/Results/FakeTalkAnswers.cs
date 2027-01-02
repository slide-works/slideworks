using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Stands in for the answers' reader in the access tests, and records what the route asked it for.
public sealed class FakeTalkAnswers : ITalkAnswers
{
    private readonly List<(string Deck, int After, int Take)> _asked = [];

    public IReadOnlyList<(int After, int Take)> AskedOf(string deck)
    {
        lock (_asked)
        {
            return [.. _asked.Where(a => a.Deck == deck).Select(a => (a.After, a.Take))];
        }
    }

    public Task<AnswerPage> PageAsync(string deckId, Guid round, int after, int take, CancellationToken ct)
    {
        lock (_asked)
        {
            _asked.Add((deckId, after, take));
        }

        return Task.FromResult(new AnswerPage([new TalkAnswer(1, "Ship behind a flag")], 1, null));
    }
}
