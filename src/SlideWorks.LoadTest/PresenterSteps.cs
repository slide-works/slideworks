using System.Diagnostics;

namespace SlideWorks.LoadTest;

// What the presenter does after the answers are in (--then), one action at a time: the action's request, then the read it
// brings from every phone that should make one. reveal is only for a round whose results the room can't see yet; answer
// shows a closed guess's real number, and only guests who answered read then.
public sealed class PresenterSteps(LoadOptions options, HttpClient http, IReadOnlyList<Voter> voters, RunState state)
{
    public const string REVEAL = "reveal";
    public const string CLOSE = "close";
    public const string ANSWER = "answer";
    // Not for --then: --rounds starts each further round with it.
    public const string ROUND = "round";

    public static readonly IReadOnlyList<string> Actions = [REVEAL, CLOSE, ANSWER];

    // What is left of the last publishes and reads before the next action, and after it for the host's next line.
    private static readonly TimeSpan SETTLE = TimeSpan.FromSeconds(2);

    // A phone may wait 3 s before it reads, on top of the time it is given to hear and read.
    private const double SPREAD_SECONDS = 3;

    public async Task RunAsync(string action, int round, CancellationToken ct)
    {
        await Task.Delay(SETTLE, TimeProvider.System, ct);
        var expecting = action == ANSWER ? voters.Where(v => v.Answered).ToList() : voters;
        var from = TimeProvider.System.GetUtcNow().ToUnixTimeMilliseconds();
        var started = Stopwatch.GetTimestamp();
        var reads = expecting.Select(v => v.ExpectRead(started)).ToList();
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/decks/{options.Deck}/polls/{options.Slide}/{action}");
        request.Headers.Add("Cookie", options.OwnerCookie);
        // A signed-in write needs the app's own Origin (the app's cross-site write guard), as a browser sends it.
        request.Headers.Add("Origin", options.Url.GetLeftPart(UriPartial.Authority));
        using var response = await http.SendAsync(request, ct);
        var requestMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        var status = (int)response.StatusCode;
        var timeout = TimeSpan.FromSeconds(options.ResultsTimeoutSeconds + SPREAD_SECONDS);
        if (status == 200)
        {
            await Task.WhenAny(Task.WhenAll(reads), Task.Delay(timeout, TimeProvider.System, ct));
            ct.ThrowIfCancellationRequested();
        }
        else
        {
            reads = [];
            expecting = [];
        }
        var got = new List<PhoneRead?>(reads.Count);
        for (var i = 0; i < reads.Count; i++)
        {
            if (reads[i].IsCompletedSuccessfully)
            {
                got.Add(await reads[i]);
            }
            else
            {
                expecting[i].ReadTimedOut();
                got.Add(null);
            }
        }
        var to = TimeProvider.System.GetUtcNow().ToUnixTimeMilliseconds();
        HostCounters? host = null;
        if (options.HostStats is { } path)
        {
            await Task.Delay(SETTLE, TimeProvider.System, ct);
            host = HostCounters.Read(path, from, to);
        }
        state.RecordStep(StepResult.From(action, round, status, requestMs, got, timeout.TotalMilliseconds, host));
    }
}
