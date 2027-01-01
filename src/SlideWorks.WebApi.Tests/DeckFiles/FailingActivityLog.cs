using SlideWorks.WebApi.Features.Activity;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The app's activity log, which fails to save while the switch is on.
public sealed class FailingActivityLog(IActivityLog inner, FailingActivity failing) : IActivityLog
{
    public Task RecordAsync(string deckId, ActivityEntry entry)
        => failing.Failing ? throw new IOException("The entry could not be saved.") : inner.RecordAsync(deckId, entry);

    public Task<IReadOnlyList<ActivityEntryRow>> ListAsync(string deckId, int max) => inner.ListAsync(deckId, max);
}

public sealed class FailingActivity
{
    public bool Failing { get; set; }
}
