using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Polls;

// The seq of a presenter's view against the events (V4): a read that saw the state before a change must not outrank the
// event of that change, or the panel drops the event and stays behind. The read is held after its last query.
[TestFixture]
[CancelAfter(60000)]
public class PollControlSeqTests : PollTestFixture
{
    private readonly Gate _gate = new();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.Decorate<IAudienceRoster>((_, inner) => new GatedJoinedRoster(inner, _gate));

    [TearDown]
    public void ReleaseTheRead() => _gate.Release();

    [Test]
    public async Task Get_WhenThePollOpensAfterItsReads_ShouldHaveALowerSeqThanTheOpenEvent()
    {
        var poll = await SeedPollAsync();
        await using var presenter = await HubReceiver.StartAsync(Factory, SignedInAs);
        await presenter.Connection.InvokeAsync("WatchAudience", poll.DeckId);
        var route = $"/api/decks/{poll.DeckId}/polls/{poll.Slide}";
        _gate.Arm("count");

        var read = Client.GetAsync(route);
        await _gate.EnteredAsync();
        (await Client.PostAsync($"{route}/open", null)).EnsureSuccessStatusCode();
        JsonElement opened;
        do
        {
            opened = (await HubReceiver.NextPollEventAsync(presenter.NextAudienceAsync)).GetProperty("control");
        }
        while (opened.GetProperty("phase").GetString() != "open");
        _gate.Release();
        var draft = await (await read).Content.ReadFromJsonAsync<JsonElement>();

        draft.GetProperty("phase").GetString().ShouldBe("draft");
        draft.GetProperty("seq").GetInt64().ShouldBeLessThan(opened.GetProperty("seq").GetInt64());
    }
}
