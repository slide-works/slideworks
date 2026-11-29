using System.Text.Json;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Support;

// The speaker's phone for the caption journeys (SW-884 L1): a SignalR connection to the real hub with the presenter's own
// sign-in cookie, joined to the presentation as a phone, so it takes control. It sends what the app's speech engine would,
// SetCaptions and SendCaption, and nothing else: the guests, the presenter window and the big screen are real browsers.
public sealed class PhoneCaptionClient : IAsyncDisposable
{
    private const string NO_SPEECH_MODEL = "acceptance-stand-in";

    private readonly HubConnection _hub;
    private readonly string _deckId;

    private PhoneCaptionClient(HubConnection hub, string deckId)
    {
        _hub = hub;
        _deckId = deckId;
    }

    // Connects as the person (the test sign-in cookie, as a browser sends it) and joins the deck's presentation as a phone.
    public static async Task<PhoneCaptionClient> JoinAsync(TestUser person, string deckId)
    {
        var hub = new HubConnectionBuilder()
            .WithUrl(AcceptanceApp.BaseUrl + DeckHub.PATH, options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.Headers["Cookie"] = $"{TestAuthScheme.COOKIE}={person.Email}";
            })
            .Build();
        try
        {
            await hub.StartAsync();
            await hub.InvokeAsync<JsonElement>("JoinPresentation", deckId, Guid.NewGuid().ToString("N"), "phone", "Speaker phone", "UTC", null);
            return new PhoneCaptionClient(hub, deckId);
        }
        catch
        {
            await hub.DisposeAsync();
            throw;
        }
    }

    // SetCaptions(Live), listening for the languages.
    public Task<JsonElement> GoLiveAsync(params string[] listening) => SetAsync("live", null, listening);

    // SetCaptions(Paused) with who paused them: "speaker" or "leftApp".
    public Task<JsonElement> PauseAsync(string pausedBy, params string[] listening) => SetAsync("paused", pausedBy, listening);

    public Task<JsonElement> StopAsync() => SetAsync("off", null, []);

    // A line still being spoken.
    public Task SendPartialAsync(long seq, string lang, string text, int slide = 1) => SendAsync(seq, "partial", lang, text, slide);

    // The line as it ended: a partial and its final share the seq.
    public Task SendFinalAsync(long seq, string lang, string text, int slide = 1) => SendAsync(seq, "final", lang, text, slide);

    public async ValueTask DisposeAsync() => await _hub.DisposeAsync();

    private Task<JsonElement> SetAsync(string state, string? pausedBy, string[] listening) =>
        _hub.InvokeAsync<JsonElement>("SetCaptions", _deckId, new { state, listening, keepTranscript = false, pausedBy });

    private Task SendAsync(long seq, string kind, string lang, string text, int slide) =>
        _hub.InvokeAsync("SendCaption", _deckId, new
        {
            seq,
            kind,
            lang,
            slide,
            heardAtMs = AcceptanceApp.Clock.GetUtcNow().ToUnixTimeMilliseconds(),
            sttMs = 120,
            text,
            sttModel = NO_SPEECH_MODEL,
            confidence = 0.9,
        });
}
