using SlideWorks.WebApi.Features.Activity;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The app's activity log with a test's hold in front of each entry.
public sealed class HeldActivityLog(IActivityLog inner, Func<string, Task> before) : IActivityLog
{
    public async Task RecordAsync(string deckId, ActivityEntry entry)
    {
        await before(deckId);
        await inner.RecordAsync(deckId, entry);
    }

    public Task<IReadOnlyList<ActivityEntryRow>> ListAsync(string deckId, int max) => inner.ListAsync(deckId, max);
}
