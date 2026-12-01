using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Support;

// An ICaptionsRoom with a Gate (key "current") after CurrentAsync has read the room, so a test can land a newer write between a
// holder's read under the lease and its write. Everything else passes through.
public sealed class GatedCaptionsRoom(ICaptionsRoom inner, Gate gate) : ICaptionsRoom
{
    public const string CURRENT = "current";

    public async Task<CaptionsRoomState> CurrentAsync(string deckId)
    {
        var read = await inner.CurrentAsync(deckId);
        await gate.PassAsync(CURRENT);
        return read;
    }

    public Task<CaptionsRoomState> SetAsync(string deckId, CaptionsRoomState state) => inner.SetAsync(deckId, state);

    public IReadOnlyList<string> DecksSpokenBy(string connectionId) => inner.DecksSpokenBy(connectionId);

    public Task<IReadOnlyList<string>> DecksAsync() => inner.DecksAsync();
}
