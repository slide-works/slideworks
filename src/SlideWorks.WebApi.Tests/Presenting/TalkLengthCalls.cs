using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Tests.Presenting;

// A fake IPresentations a fixture registers with ConfigureTestServices: it keeps every TalkLengthChangedAsync call and
// refuses the rest of the registry, which the talk-length tests never reach.
public sealed class TalkLengthCalls : IPresentations
{
    private readonly ConcurrentQueue<(string DeckId, int? Minutes)> _calls = new();

    // The talk lengths the deck was told, in order. One fixture shares one registry across its tests, so ask per deck.
    public IReadOnlyList<int?> For(string deckId) => [.. _calls.Where(call => call.DeckId == deckId).Select(call => call.Minutes)];

    public Task TalkLengthChangedAsync(string deckId, int? minutes)
    {
        _calls.Enqueue((deckId, minutes));
        return Task.CompletedTask;
    }

    public Task<PresentationJoined> JoinAsync(string connectionId, string deckId, string clientId, PresentationRole role, string label, string timeZone, PresentationResume? resume, string? name = null)
        => throw new NotSupportedException();

    public Task<PresentationState> UpdateAsync(string connectionId, string deckId, PresentationUpdate update) => throw new NotSupportedException();

    public Task<PresentationState> SetTimerAsync(string connectionId, string deckId, TimerCommand command) => throw new NotSupportedException();

    public Task<PresentationState> SetCountdownAsync(string connectionId, string deckId, CountdownRequest request) => throw new NotSupportedException();

    public Task<PresentationState> SetWheelAsync(string connectionId, string deckId, WheelRequest request) => throw new NotSupportedException();

    public Task<PresentationState> ReportCountdownSoundAsync(string connectionId, string deckId, bool blocked) => throw new NotSupportedException();

    public Task LeaveAsync(string connectionId, string deckId) => Task.CompletedTask;

    public Task<IReadOnlyList<string>> LeaveAllAsync(string connectionId) => Task.FromResult<IReadOnlyList<string>>([]);

    public Task<PresentationRole?> RoleOfAsync(string deckId, string connectionId) => throw new NotSupportedException();

    public Task<PresentationControl> ControlAsync(string deckId) => throw new NotSupportedException();

    public Task<RoleAndControl> RoleAndControlAsync(string deckId, string connectionId) => throw new NotSupportedException();

    public Task<PresentationControl> TakeControlAsync(string deckId, string connectionId, string? name) => throw new NotSupportedException();

    public Task<LivePresentationsView> ListLiveAsync(Func<IReadOnlyCollection<string>, Task<IReadOnlySet<string>>> presentable) => throw new NotSupportedException();

    public Task<PresentationState?> GetAsync(string deckId) => throw new NotSupportedException();

    public Task<PresentationState> StartAsync(string deckId) => throw new NotSupportedException();

    public Task ToQuizStartAsync(string deckId) => throw new NotSupportedException();

    public Task ToLiveCountdownAsync(string deckId) => throw new NotSupportedException();

    public Task ToLiveWheelsAsync(string deckId) => throw new NotSupportedException();

    public Task ToRestartedQuizAsync(string deckId, int slide, IReadOnlyList<int> winners) => throw new NotSupportedException();
}
