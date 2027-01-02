using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the page's view, which works out the minutes and the average answered, and marks the read.
[RegisterPerRequest(For = typeof(ITalkViews))]
public class StubTalkViews(ITalkResults results, IDisplayDates dates) : ITalkViews
{
    private const int FIRST = 5;

    public async Task<TalkView> ReadAsync(string deckId, Guid talk, CancellationToken ct)
    {
        var read = await results.ReadAsync(deckId, talk, FIRST, ct);
        return new TalkView(read.Id, dates.Format(read.StartedAt), read.EndedAt is null, read.Joined, 1, null, read.Questions);
    }
}
