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
// With --then it then follows the audience state and reads its view again after the presenter's actions, as PhoneReads says.
public sealed class Voter(LoadOptions options, Uri hubBase, HttpClient http, RunState state, string? language = null, Random? random = null, int guest = 0, RoundEnd? end = null) : ILoadGuest
{
    private const string HUB_PATH = "/hubs/deck";
    private const string AUDIENCE_EVENT = "audienceEvent";

    // The longest a phone waits before it reads where its guess stands (questionAnswerSession.ts, STANDING_WAIT_MS).
    private const int STANDING_WAIT_MS = 3000;

    // How many different words a room's guests send, and the refusal a phone sends again after.
    private const int OPEN_WORDS = 40;
    private const string STALE = "stale";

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
    // With --then only: what the phone holds of the activity, whether it has an answer in the round, and the read the
    // presenter's last action is waited for.
    private PhoneReads.Mark? _mark;
    private bool _answered;
    private TaskCompletionSource<PhoneRead>? _expected;
    private long _actionStarted;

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
            Hold(view);
            return true;
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            Fail($"join: {Describe(e)}");
            return false;
        }
    }

    // What the phone holds once it has read its view; the voter has then joined.
    public void Hold(PollWire.View view)
    {
        _activity = view.Activity;
        _revision = view.Mine?.Revision ?? 0;
        _mark = PhoneReads.Mark.Of(view.Activity);
        Joined = true;
        state.RecordJoined(language);
    }

    // Sends the one answer, then waits for the tally that includes it. Call it only after JoinAsync returned true; the answer is one request, so `remaining` is not used.
    public async Task ActAsync(TimeSpan remaining, CancellationToken ct)
    {
        if (LoadOptions.AsksOpen(options.Quick))
        {
            await SendOpenAsync(ct);
            return;
        }
        // A guess and a pin have no texts.
        if (_activity?.Round is not { Length: > 0 } round || _activity.Options is not { } optionList
            || (optionList.Count == 0 && _activity.Ask is null) || _activity.Phase != "open")
        {
            if (end is not null)
            {
                state.RecordNoRound();
            }
            Fail($"answer: no open round (phase {_activity?.Phase ?? "none"})");
            return;
        }
        var body = Body(round, optionList.Count);
        var started = Stopwatch.GetTimestamp();
        var sentBeforeEnd = end?.Left(started);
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
            if (end is not null)
            {
                state.RecordAnswerFailed();
            }
            Fail($"answer: {Describe(e)}");
            return;
        }
        using (response)
        {
            var writeMs = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
            if (response.StatusCode != HttpStatusCode.OK)
            {
                var responseAt = Stopwatch.GetTimestamp();
                var refusal = await ReadRefusalAsync(response, ct);
                switch (end?.Judge(response.StatusCode, refusal, responseAt))
                {
                    case AnswerVerdict.RefusedLate:
                        // What the limit is for, so it is no error, and there is no tally to wait for.
                        state.RecordRefusedLate(sentBeforeEnd!.Value.TotalMilliseconds);
                        lock (_lock)
                        {
                            _resultsDone = true;
                        }
                        return;
                    case AnswerVerdict.RefusedInTime:
                        state.RecordRefusedInTime();
                        Fail($"answer: {Text(response, refusal)}, though it arrived in time");
                        return;
                    case AnswerVerdict.Failed:
                        state.RecordAnswerFailed();
                        break;
                }
                Fail($"answer: {Text(response, refusal)}");
                return;
            }
            var acknowledgedAt = Stopwatch.GetTimestamp();
            _answered = true;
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

    // A quick word cloud or short text (SW-619 C11) is answered on the slide's routes, against the revision the phone reads
    // there. Every answer raises it, so in a busy room a send is refused as stale and made again, until the run is cancelled.
    // Its write time is from the first read to the accepted send.
    private async Task SendOpenAsync(CancellationToken ct)
    {
        if (_activity is not { Phase: "open", Round: { Length: > 0 } round })
        {
            Fail($"answer: no open round (phase {_activity?.Phase ?? "none"})");
            return;
        }
        var cloud = options.Quick == "cloud";
        var route = $"{GuestLanguage.Prefix(language)}/api/join/{options.Code}/slides/{options.Slide}";
        var text = $"word{guest % OPEN_WORDS}";
        var started = Stopwatch.GetTimestamp();
        try
        {
            while (true)
            {
                using var read = new HttpRequestMessage(HttpMethod.Get, $"{route}/response");
                read.Headers.Add("Cookie", _cookie);
                using var view = await http.SendAsync(read, ct);
                if (view.StatusCode != HttpStatusCode.OK)
                {
                    Fail($"answer: view {await RefusalAsync(view, ct)}");
                    return;
                }
                var revision = (await view.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("revision").GetInt32();
                using var send = new HttpRequestMessage(HttpMethod.Put, $"{route}/{(cloud ? "words" : "answer")}")
                {
                    Content = JsonContent.Create<object>(cloud ? new { round, revision, words = new[] { text } } : new { round, revision, text }),
                };
                send.Headers.Add("Cookie", _cookie);
                using var response = await http.SendAsync(send, ct);
                if (response.StatusCode == HttpStatusCode.OK)
                {
                    break;
                }
                var refusal = await ReadRefusalAsync(response, ct);
                if (refusal?.Error != STALE)
                {
                    Fail($"answer: {Text(response, refusal)}");
                    return;
                }
            }
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            Fail($"answer: {Describe(e)}");
            return;
        }
        _answered = true;
        state.RecordWrite(Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        lock (_lock)
        {
            _resultsDone = true;
        }
    }

    // A poll's answer is picks, a question's is values.
    private object Body(string round, int textCount) => _activity?.Ask is { } ask
        ? new { round, values = QuestionValues.For(ask, textCount, random ?? Dice.Seeded(options.Seed), guest), revision = _revision }
        : new { round, picks = PickChoice.For(options.Pick, textCount), revision = _revision };

    // Whether this phone has an answer in the round, so it reads again when a guess's real number is shown.
    public bool Answered => _answered;

    // The read the presenter's next action should bring from this phone. Call it before the action; `started` is when the
    // action is sent. The task never ends when the phone hears nothing.
    public Task<PhoneRead> ExpectRead(long started)
    {
        lock (_lock)
        {
            _actionStarted = started;
            _expected = new TaskCompletionSource<PhoneRead>(TaskCreationOptions.RunContinuationsAsynchronously);
            return _expected.Task;
        }
    }

    // A read that never came: the voter is one error, as for a tally.
    public void ReadTimedOut() => Fail("read: timed out");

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

    // The state tells a phone that the activity moved. It reads again as questionAnswerSession.ts does (PhoneReads).
    private void OnAudienceState(JsonElement state)
    {
        if (!state.TryGetProperty("activity", out var activity) || activity.ValueKind != JsonValueKind.Object)
        {
            return;
        }
        var next = PhoneReads.Mark.Of(activity.Deserialize<PollWire.Activity>(PollWire.JSON));
        TaskCompletionSource<PhoneRead>? expected;
        PhoneReads.When when;
        long started;
        lock (_lock)
        {
            if (_mark is not { } before || next is null)
            {
                return;
            }
            when = PhoneReads.After(before, next, _answered);
            _mark = next;
            if (when == PhoneReads.When.Never)
            {
                return;
            }
            if (next.Round != before.Round)
            {
                StartRound();
            }
            (expected, started, _expected) = (_expected, _actionStarted, null);
        }
        var heardMs = expected is null ? 0 : Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        var wait = when == PhoneReads.When.AfterAWait ? Dice.Next(STANDING_WAIT_MS) : 0;
        _ = ReadAgainAsync(expected, started, heardMs, wait);
    }

    // Nothing of the last round carries over: no answer, and no tally to wait for yet.
    private void StartRound()
    {
        _answered = false;
        _resultsDone = false;
        _seenAnswered = 0;
        _awaited = int.MaxValue;
        _reached = null;
    }

    // The read, timed from the request to the last byte of the view. A new round's view brings the round to answer.
    private async Task ReadAgainAsync(TaskCompletionSource<PhoneRead>? expected, long started, double heardMs, int waitMs)
    {
        var read = new PhoneRead(false, heardMs, 0, 0, 0);
        try
        {
            await Task.Delay(TimeSpan.FromMilliseconds(waitMs), TimeProvider.System);
            var sent = Stopwatch.GetTimestamp();
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{GuestLanguage.Prefix(language)}/api/join/{options.Code}/poll");
            request.Headers.Add("Cookie", _cookie);
            using var response = await http.SendAsync(request);
            var body = await response.Content.ReadAsByteArrayAsync();
            var ms = Stopwatch.GetElapsedTime(sent).TotalMilliseconds;
            if (response.StatusCode != HttpStatusCode.OK)
            {
                Fail($"read: {(int)response.StatusCode}");
            }
            else
            {
                var view = JsonSerializer.Deserialize<PollWire.View>(body, PollWire.JSON);
                if (view?.Activity?.Round != _activity?.Round)
                {
                    _activity = view?.Activity;
                    _revision = view?.Mine?.Revision ?? 0;
                }
                read = new PhoneRead(true, heardMs, ms, Stopwatch.GetElapsedTime(started).TotalMilliseconds, body.Length);
            }
        }
        catch (Exception e) when (!_disposing)
        {
            Fail($"read: {Describe(e)}");
        }
        expected?.TrySetResult(read);
    }

    // Only a pollTally for this round counts. The harness reads leniently: other events and unknown fields are ignored.
    private void OnAudienceEvent(JsonElement e)
    {
        if (options.Then.Count > 0 && e.TryGetProperty("type", out var kind) && kind.GetString() == "audienceState")
        {
            OnAudienceState(e);
            return;
        }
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

    private static async Task<string> RefusalAsync(HttpResponseMessage response, CancellationToken ct) =>
        Text(response, await ReadRefusalAsync(response, ct));

    private static async Task<PollWire.Refusal?> ReadRefusalAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            return await response.Content.ReadFromJsonAsync<PollWire.Refusal>(PollWire.JSON, ct);
        }
        catch (JsonException)
        {
            // Not a JSON body: the status alone names the refusal.
            return null;
        }
    }

    private static string Text(HttpResponseMessage response, PollWire.Refusal? refusal) =>
        refusal?.Error is { } error ? $"{(int)response.StatusCode} {error}" : $"{(int)response.StatusCode}";

    private static string Describe(Exception e) => e is HttpRequestException ? $"http: {e.Message}" : e.GetType().Name + ": " + e.Message;
}
