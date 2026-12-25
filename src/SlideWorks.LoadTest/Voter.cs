using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;

namespace SlideWorks.LoadTest;

// One guest, as a phone is: a sw_guest cookie of its own, a hub connection over WebSockets that has called JoinAudience,
// then the guest poll view, and one answer. It measures the answer's write (request sent to response read) and then how long the
// first pollTally on its own connection whose answered count includes its answer took to arrive. It sends no Origin, as a
// client that isn't a browser doesn't. Every refusal is counted by kind in RunState, never swallowed.
public sealed class Voter(LoadOptions options, Uri hubBase, HttpClient http, RunState state, string? language = null, Random? random = null) : ILoadGuest
{
    private const string HUB_PATH = "/hubs/deck";
    private const string AUDIENCE_EVENT = "audienceEvent";

    private readonly string _cookie = $"sw_guest={Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16))}";
    private readonly object _lock = new();
    private HubConnection? _hub;
    private PollWire.Activity? _activity;
    private int _revision;
    private int _seenAnswered;
    private int _awaited = int.MaxValue;
    private long _reachedAt;
    private TaskCompletionSource? _reached;
    private bool _errored;
    private bool _dropped;
    private bool _resultsDone;
    private volatile bool _disposing;

    public bool Joined { get; private set; }

    // The view, then the hub: the voter is joined once JoinAudience has returned. False, with the error counted, when any step
    // is refused.
    public async Task<bool> JoinAsync(CancellationToken ct)
    {
        try
        {
            _hub = new HubConnectionBuilder()
                .WithUrl(new Uri(hubBase, HUB_PATH), o =>
                {
                    o.Transports = HttpTransportType.WebSockets;
                    o.SkipNegotiation = false;
                    o.Headers["Cookie"] = _cookie;
                })
                .Build();
            _hub.On<JsonElement>(AUDIENCE_EVENT, OnAudienceEvent);
            _hub.Closed += OnClosed;
            await StartHubAsync(ct);
            await _hub.InvokeAsync<JsonElement>("JoinAudience", options.Code, ct);
            if (language is not null && await GuestLanguage.SetAsync(_hub, options.Code, language, state, ct) is { } languageError)
            {
                Fail(languageError);
                return false;
            }
            // The poll view only after JoinAudience: the app answers no_session to a guest who is not on the session's roster.
            var view = await ReadViewAsync(ct);
            if (view is null)
            {
                return false;
            }
            _activity = view.Activity;
            _revision = view.Mine?.Revision ?? 0;
            Joined = true;
            state.RecordJoined(language);
            return true;
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            Fail($"join: {Describe(e)}");
            return false;
        }
    }

    // Sends the one answer, then waits for the tally that includes it. Call it only after JoinAsync returned true; the answer is one request, so `remaining` is not used.
    public async Task ActAsync(TimeSpan remaining, CancellationToken ct)
    {
        if (_activity?.Round is not { Length: > 0 } round || _activity.Options is not { Count: > 0 } optionList || _activity.Phase != "open")
        {
            Fail($"answer: no open round (phase {_activity?.Phase ?? "none"})");
            return;
        }
        var body = Body(round, optionList.Count);
        var started = Stopwatch.GetTimestamp();
        HttpResponseMessage response;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Put, $"{GuestLanguage.Prefix(language)}/api/join/{options.Code}/poll/answer")
            {
                Content = JsonContent.Create(body),
            };
            request.Headers.Add("Cookie", _cookie);
            response = await http.SendAsync(request, ct);
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            Fail($"answer: {Describe(e)}");
            return;
        }
        using (response)
        {
            var writeMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            if (response.StatusCode != HttpStatusCode.OK)
            {
                Fail($"answer: {await RefusalAsync(response, ct)}");
                return;
            }
            var acknowledgedAt = Stopwatch.GetTimestamp();
            if (options.NoResults)
            {
                // Tallies are not expected, so there is nothing more to wait for.
                state.RecordWrite(writeMs);
                lock (_lock)
                {
                    _resultsDone = true;
                }
                return;
            }
            await WaitForResultsAsync(state.RecordWrite(writeMs), acknowledgedAt, ct);
        }
    }

    // A poll's answer is picks, a question's is values.
    private object Body(string round, int textCount) => _activity?.Ask is { } ask
        ? new { round, values = QuestionValues.For(ask, textCount, random ?? Dice.Seeded(options.Seed)), revision = _revision }
        : new { round, picks = PickChoice.For(options.Pick, textCount), revision = _revision };

    public async ValueTask DisposeAsync()
    {
        _disposing = true;
        if (_hub is not null)
        {
            await _hub.DisposeAsync();
        }
    }

    private async Task<PollWire.View?> ReadViewAsync(CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{GuestLanguage.Prefix(language)}/api/join/{options.Code}/poll");
        request.Headers.Add("Cookie", _cookie);
        using var response = await http.SendAsync(request, ct);
        if (response.StatusCode != HttpStatusCode.OK)
        {
            Fail($"join: view {await RefusalAsync(response, ct)}");
            return null;
        }
        return await response.Content.ReadFromJsonAsync<PollWire.View>(PollWire.JSON, ct);
    }

    // Waits until a tally with at least `awaited` answered has been seen on this connection, up to the results timeout. One
    // that arrived before the 200 counts as zero.
    private async Task WaitForResultsAsync(int awaited, long acknowledgedAt, CancellationToken ct)
    {
        Task reached;
        lock (_lock)
        {
            _awaited = awaited;
            if (_dropped)
            {
                return;
            }
            if (_seenAnswered >= awaited)
            {
                _resultsDone = true;
                state.RecordResults(0);
                return;
            }
            _reached = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            reached = _reached.Task;
        }
        var timeout = TimeSpan.FromSeconds(options.ResultsTimeoutSeconds);
        var winner = await Task.WhenAny(reached, Task.Delay(timeout, TimeProvider.System, ct));
        ct.ThrowIfCancellationRequested();
        if (winner == reached)
        {
            lock (_lock)
            {
                if (_dropped)
                {
                    return;
                }
                state.RecordResults(Math.Max(0, Stopwatch.GetElapsedTime(acknowledgedAt, _reachedAt).TotalMilliseconds));
            }
            return;
        }
        lock (_lock)
        {
            if (_dropped)
            {
                return;
            }
            _resultsDone = true;
            state.RecordResultsTimeout(timeout.TotalMilliseconds);
            // A voter who never saw its result is an error for the gate too, once (Fail keeps it to one per voter). It is
            // never also a drop: _resultsDone makes a later Closed a no-op, and a dropped voter returned above.
            Fail("results: timed out");
        }
    }

    // A connection that fails to start counts as dropped (and the join fails with it); one that closes before this voter has
    // its tally, other than through our own dispose, is dropped too. A voter is one error at most, and a dropped voter's
    // wait for results ends without a sample, so it is neither also a timeout nor a result.
    private async Task StartHubAsync(CancellationToken ct)
    {
        try
        {
            await _hub!.StartAsync(ct);
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            state.RecordDropped();
            throw;
        }
    }

    private Task OnClosed(Exception? error)
    {
        lock (_lock)
        {
            if (_disposing || _resultsDone || _dropped)
            {
                return Task.CompletedTask;
            }
            _dropped = true;
            state.RecordDropped();
            Fail($"hub: connection closed{(error is null ? string.Empty : ": " + error.Message)}");
            _reached?.TrySetResult();
        }
        return Task.CompletedTask;
    }

    // One error per voter: the first reason counts, so a voter that dropped and then had a refusal is not counted twice.
    private void Fail(string kind)
    {
        lock (_lock)
        {
            if (_errored)
            {
                return;
            }
            _errored = true;
            state.RecordError(kind);
        }
    }

    // Only a pollTally for this round counts. The harness reads leniently: other events and unknown fields are ignored.
    private void OnAudienceEvent(JsonElement e)
    {
        if (!e.TryGetProperty("type", out var type) || type.GetString() != "pollTally"
            || !e.TryGetProperty("answered", out var answered) || !answered.TryGetInt32(out var count)
            || (e.TryGetProperty("round", out var round) && round.GetString() != _activity?.Round))
        {
            return;
        }
        lock (_lock)
        {
            _seenAnswered = Math.Max(_seenAnswered, count);
            if (_seenAnswered >= _awaited && _reached is { Task.IsCompleted: false })
            {
                _resultsDone = true;
                _reachedAt = Stopwatch.GetTimestamp();
                _reached.TrySetResult();
            }
        }
    }

    private static async Task<string> RefusalAsync(HttpResponseMessage response, CancellationToken ct)
    {
        string? error = null;
        try
        {
            error = (await response.Content.ReadFromJsonAsync<PollWire.Refusal>(PollWire.JSON, ct))?.Error;
        }
        catch (JsonException)
        {
            // Not a JSON body: the status alone names the refusal.
        }
        return error is null ? $"{(int)response.StatusCode}" : $"{(int)response.StatusCode} {error}";
    }

    private static string Describe(Exception e) => e is HttpRequestException ? $"http: {e.Message}" : e.GetType().Name + ": " + e.Message;
}
