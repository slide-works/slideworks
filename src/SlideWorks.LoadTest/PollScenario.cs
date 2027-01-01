using System.Diagnostics;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR.Client;

namespace SlideWorks.LoadTest;

// One answer per voter on an open round of a poll or a question, and the time to the first tally that includes it. With
// --quick it starts the quick poll first (SW-619) and closes it when the run ends, however it ends.
public sealed class PollScenario(LoadOptions options, HttpClient http) : ILoadScenario, IAsyncDisposable
{
    private RunState? _state;

    // The quick poll this run started, until it is closed.
    private string? _quick;

    // Each guest's own seed comes from this one, in the order the guests are made, so --seed repeats a run's answers.
    private readonly Random _seeds = Dice.Seeded(options.Seed);
    private int _guests;

    public string Action => "answering";

    // With --last: when the round's time runs out, from the view PrepareAsync read.
    public RoundEnd? End { get; private set; }

    // The run's samples; set by PrepareAsync. The presenter's close line reads the acknowledged count from it.
    public RunState State => _state ?? throw new InvalidOperationException("PrepareAsync has not run.");

    public async Task PrepareAsync(CancellationToken ct)
    {
        if (options.Quick is not null)
        {
            ct.ThrowIfCancellationRequested();
            await StartQuickPollAsync();
        }
        _state = new RunState(await BaselineAsync(ct));
    }

    public ILoadGuest CreateGuest(Uri hubBase, string? language) => new Voter(options, hubBase, http, State, language, Dice.Seeded(_seeds.Next(int.MaxValue)), _guests++, End);

    public IRunReport Report() => LoadReport.From(options, State);

    // Closes the quick poll so that the next run can start one. It takes no token, so a cancelled run closes it too, and it
    // only reports a failure, so as not to hide why the run ended.
    public async ValueTask DisposeAsync()
    {
        if (_quick is not { } quick)
        {
            return;
        }
        _quick = null;
        try
        {
            using var request = OwnerPost($"/api/decks/{options.Deck}/quick-polls/{quick}/close");
            using var response = await http.SendAsync(request);
            if (!response.IsSuccessStatusCode)
            {
                await Console.Error.WriteLineAsync($"Closing the quick poll answered {(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}.");
            }
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            await Console.Error.WriteLineAsync($"Closing the quick poll failed: {e.Message}");
        }
    }

    // Starts the quick poll on the slide the presenter has been moved to (Presenter.StartAsync, which runs before this). A
    // cancel doesn't stop it halfway: the run has to learn the id of what it started, to close it.
    private async Task StartQuickPollAsync()
    {
        using var request = OwnerPost($"/api/decks/{options.Deck}/quick-polls");
        request.Content = JsonContent.Create(new { slide = options.Slide, preset = options.Quick });
        using var response = await http.SendAsync(request);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException(
                $"Starting the quick poll answered {(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}. Is --slide a slide with no question of its own, and no quick poll open?");
        }
        var started = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var view = started.GetProperty(LoadOptions.AsksOpen(options.Quick) ? "open" : "poll");
        _quick = view.GetProperty("quick").GetProperty("id").GetString();
    }

    private HttpRequestMessage OwnerPost(string path)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("Cookie", options.OwnerCookie);
        // A signed-in write needs the app's own Origin, as Presenter's close does.
        request.Headers.Add("Origin", options.Url.GetLeftPart(UriPartial.Authority));
        return request;
    }

    // A fresh guest reads the poll first: a run against a poll that is not open would only measure refusals, so it stops, and
    // the tally it finds is what the voters' answers are counted from.
    private async Task<int> BaselineAsync(CancellationToken ct)
    {
        var cookie = $"sw_guest={Convert.ToHexStringLower(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16))}";
        // The app gives the poll view only to a guest on the session's roster, so this guest joins the audience first.
        await using var hub = Presenter.Hub(options.Url, cookie);
        await hub.StartAsync(ct);
        await hub.InvokeAsync<System.Text.Json.JsonElement>("JoinAudience", options.Code, ct);
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/join/{options.Code}/poll");
        request.Headers.Add("Cookie", cookie);
        var sent = Stopwatch.GetTimestamp();
        using var response = await http.SendAsync(request, ct);
        var received = Stopwatch.GetTimestamp();
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"GET /api/join/{options.Code}/poll answered {(int)response.StatusCode}. Is the code live?");
        }
        var view = await response.Content.ReadFromJsonAsync<PollWire.View>(PollWire.JSON, ct);
        if (view?.Activity is not { Phase: "open", Round: not null })
        {
            throw new InvalidOperationException($"The poll is not open (phase {view?.Activity?.Phase ?? "none"}). Open a poll round on the deck and run again.");
        }
        // The tally a guest gets follows the poll's results setting. Under any other the thresholds would start from 0 and the
        // results would read low, so the run is refused unless tallies are not expected at all.
        if (!options.NoResults && !string.Equals(view.Activity.Results, "live", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"The poll's results setting is '{view.Activity.Results ?? "unknown"}', not 'live', so the results timing would read low. Set the poll to live results, or pass {LoadOptions.NO_RESULTS}.");
        }
        if (QuestionValues.Refusal(view.Activity.Ask, options.Pick) is { } refused)
        {
            throw new InvalidOperationException(refused);
        }
        if (options.Last is not null)
        {
            End = view.Activity.Clock is { } clock
                ? new RoundEnd(sent, received, TimeSpan.FromMilliseconds(clock.ClosesAt - clock.Now))
                : throw new InvalidOperationException("The poll has no time limit, which --last needs. Set one and run again.");
        }
        return view.Tally?.Answered ?? 0;
    }
}
