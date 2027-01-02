using System.Threading.Channels;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The deck's DeckFilesChanged events on one app since this was made. The bus delivers after the publish, so a test waits
// for each one; subscribe before the first write, and an earlier write's event can't stand in for a later one.
public sealed class FilesChangedFeed : IDisposable
{
    private readonly Channel<DeckEvent> _events = Channel.CreateUnbounded<DeckEvent>();
    private readonly IDisposable _subscription;

    public FilesChangedFeed(IDeckEvents events, string deckId)
        => _subscription = events.Subscribe(deckId, published =>
        {
            if (published is DeckFilesChanged)
            {
                _events.Writer.TryWrite(published);
            }
            return Task.CompletedTask;
        });

    // Waits for the next one, and fails the test when none comes.
    public async Task NextAsync()
    {
        using var limit = new CancellationTokenSource(Gate.DefaultLimit);
        await _events.Reader.ReadAsync(limit.Token);
    }

    public void Dispose() => _subscription.Dispose();
}
