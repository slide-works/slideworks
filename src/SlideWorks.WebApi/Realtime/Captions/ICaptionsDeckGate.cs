namespace SlideWorks.WebApi.Realtime.Captions;

// The deck's captions gate as its callers use it (see CaptionsDeckGate): wait for the deck's lock, release by disposing the result.
public interface ICaptionsDeckGate
{
    Task<IAsyncDisposable> LockAsync(string deckId);
}
