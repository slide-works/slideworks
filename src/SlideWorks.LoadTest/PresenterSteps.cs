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

    // Time for the load host to write its next line after an action.
    private static readonly TimeSpan HOST_LINE = TimeSpan.FromSeconds(1);

    // A phone may wait 3 s before it reads, on top of the time it is given to hear and read.
    private const double SPREAD_SECONDS = 3;

    // Waits --settle seconds first, so the last publishes and reads are done. A slow screen catches up in that time too.
    public async Task RunAsync(string action, int round, CancellationToken ct)
    {
        await Task.Delay(TimeSpan.FromSeconds(options.SettleSeconds), TimeProvider.System, ct);
        await using var tool = new ToolLoad();
        var expecting = action == ANSWER ? voters.Where(v => v.Answered).ToList() : voters;
        var from = TimeProvider.System.GetUtcNow().ToUnixTimeMilliseconds();
        tool.Start();
        var started = Stopwatch.GetTimestamp();
        var reads = expecting.Select(v => v.ExpectRead(started)).ToList();
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/decks/{options.Deck}/polls/{options.Slide}/{action}");
        request.Headers.Add("Cookie", options.OwnerCookie);
        // A signed-in write needs the app's own Origin (the app's cross-site write guard), as a browser sends it.
        request.Headers.Add("Origin", options.Url.GetLeftPart(UriPartial.Authority));
        var status = await SendAsync(request, ct);
        var requestMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        var timeout = TimeSpan.FromSeconds(options.ResultsTimeoutSeconds + SPREAD_SECONDS);
        // An app that answered too late or with its own error may still have done the action and told the phones: their
        // reads are kept. A refusal (4xx) brings none.
        if (status is < 400 or >= 500)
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
        var (toolCpuMs, toolLateMs) = tool.Read();
        HostCounters? host = null;
        if (options.HostStats is { } path)
        {
            await Task.Delay(HOST_LINE, TimeProvider.System, ct);
            host = HostCounters.Read(path, from, to);
        }
        state.RecordStep(StepResult.From(action, round, status, requestMs, got, timeout.TotalMilliseconds, host) with { ToolCpuMs = toolCpuMs, ToolLateMs = toolLateMs });
    }

    // The action's status, or NO_RESPONSE when none came within the client's timeout; the run goes on to its report.
    private async Task<int> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        try
        {
            using var response = await http.SendAsync(request, ct);
            return (int)response.StatusCode;
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return StepResult.NO_RESPONSE;
        }
    }
}
