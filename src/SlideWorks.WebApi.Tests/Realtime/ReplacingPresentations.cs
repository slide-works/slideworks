using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Tests.Realtime;

// The real registry with hooks: after RoleOfAsync returns, so a test can replace a phone's connection (a reconnect with the same
// clientId, through the real registry) between two separate reads of the same connection, and before Play again's move.
// Everything else delegates. A test swaps it in with ConfigureTestServices and sets a hook; with none set it only delegates.
public sealed class ReplacingPresentations(Presentations inner) : IPresentations
{
    public Func<string, string, Task>? AfterRoleOfAsync { get; set; }

    public async Task<PresentationRole?> RoleOfAsync(string deckId, string connectionId)
    {
        var role = await inner.RoleOfAsync(deckId, connectionId);
        var hook = AfterRoleOfAsync;
        if (hook != null)
        {
            await hook(deckId, connectionId);
        }
        return role;
    }

    public Task<PresentationJoined> JoinAsync(string connectionId, string deckId, string clientId, PresentationRole role, string label, string timeZone, PresentationResume? resume, string? name = null)
        => inner.JoinAsync(connectionId, deckId, clientId, role, label, timeZone, resume, name);

    public Task<PresentationState> UpdateAsync(string connectionId, string deckId, PresentationUpdate update) => inner.UpdateAsync(connectionId, deckId, update);

    public Task<PresentationState> SetTimerAsync(string connectionId, string deckId, TimerCommand command) => inner.SetTimerAsync(connectionId, deckId, command);

    public Task<PresentationState> SetCountdownAsync(string connectionId, string deckId, CountdownRequest request) => inner.SetCountdownAsync(connectionId, deckId, request);

    public Task<PresentationState> SetWheelAsync(string connectionId, string deckId, WheelRequest request) => inner.SetWheelAsync(connectionId, deckId, request);

    public Task<PresentationState> ReportCountdownSoundAsync(string connectionId, string deckId, bool blocked) => inner.ReportCountdownSoundAsync(connectionId, deckId, blocked);

    public Task LeaveAsync(string connectionId, string deckId) => inner.LeaveAsync(connectionId, deckId);

    public Task<IReadOnlyList<string>> LeaveAllAsync(string connectionId) => inner.LeaveAllAsync(connectionId);

    public Task<PresentationControl> ControlAsync(string deckId) => inner.ControlAsync(deckId);

    public Task<RoleAndControl> RoleAndControlAsync(string deckId, string connectionId) => inner.RoleAndControlAsync(deckId, connectionId);

    public Task<PresentationControl> TakeControlAsync(string deckId, string connectionId, string? name) => inner.TakeControlAsync(deckId, connectionId, name);

    public Task<LivePresentationsView> ListLiveAsync(Func<IReadOnlyCollection<string>, Task<IReadOnlySet<string>>> presentable) => inner.ListLiveAsync(presentable);

    public Task TalkLengthChangedAsync(string deckId, int? minutes) => inner.TalkLengthChangedAsync(deckId, minutes);

    public Task<PresentationState?> GetAsync(string deckId) => inner.GetAsync(deckId);

    public Task<PresentationState> StartAsync(string deckId) => inner.StartAsync(deckId);

    public Task ToQuizStartAsync(string deckId) => inner.ToQuizStartAsync(deckId);

    public Task ToLiveCountdownAsync(string deckId) => inner.ToLiveCountdownAsync(deckId);

    public Task ToLiveWheelsAsync(string deckId) => inner.ToLiveWheelsAsync(deckId);

    // Runs before Play again's move, when the new run is committed: what else happens in between, or the move failing.
    public Func<string, Task>? BeforeToRestartedQuizAsync { get; set; }

    public async Task ToRestartedQuizAsync(string deckId, int slide, IReadOnlyList<int> winners)
    {
        var hook = BeforeToRestartedQuizAsync;
        if (hook != null)
        {
            await hook(deckId);
        }
        await inner.ToRestartedQuizAsync(deckId, slide, winners);
    }
}
