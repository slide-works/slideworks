using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Tests.Support;

// IDrawJobs in memory, with the rules of the real store (DrawJobsContract holds both to them). Holds, WaitingSince and
// Deadline are on the given clock; a wait's atMost is real time, so a missed change can't hang a test that stops that clock.
public sealed class FakeDrawJobs(TimeProvider clock, DrawTimes times) : IDrawJobs
{
    private readonly Lock _gate = new();
    private readonly SortedDictionary<long, Row> _rows = [];
    private readonly List<(long? Id, DrawLane? Lane, TaskCompletionSource Changed)> _waiters = [];
    private long _lastId;

    // The ids of the rows still there, oldest first.
    public IReadOnlyList<long> Ids
    {
        get
        {
            lock (_gate)
            {
                return [.. _rows.Keys];
            }
        }
    }

    public Task<long> AddAsync(DrawWork work, TimeSpan deadline, CancellationToken ct)
    {
        lock (_gate)
        {
            if (work.Lane == DrawLane.Preview
                && _rows.Values.Count(r => r.Work.Lane == DrawLane.Preview && r.State == DrawState.Waiting && !IsPast(r)) >= DrawLimits.WAITING_MAX)
            {
                return Task.FromException<long>(new DrawBusyException());
            }
            var row = new Row { Id = ++_lastId, Work = work, WaitingSince = clock.GetUtcNow(), Deadline = clock.GetUtcNow() + deadline };
            _rows.Add(row.Id, row);
            Changed(row);
            return Task.FromResult(row.Id);
        }
    }

    public Task<ClaimedJob?> ClaimAsync(DrawLane lane, bool lastResort, CancellationToken ct)
    {
        lock (_gate)
        {
            var now = clock.GetUtcNow();
            foreach (var row in _rows.Values.Where(r => r.Work.Lane == lane && !IsPast(r)))
            {
                FailIfSpent(row);
                var free = row.State == DrawState.Waiting || (row.State == DrawState.Drawing && row.LeaseUntil < now);
                if (free && (!lastResort || now - row.WaitingSince >= times.LastResort))
                {
                    row.State = DrawState.Drawing;
                    row.LeaseId = Guid.NewGuid();
                    row.LeaseUntil = now + times.Hold;
                    row.Attempts++;
                    Changed(row);
                    return Task.FromResult<ClaimedJob?>(new ClaimedJob(row.Id, row.LeaseId, row.Work, row.HandedBack));
                }
            }
            return Task.FromResult<ClaimedJob?>(null);
        }
    }

    public Task<bool> RenewAsync(long id, Guid leaseId, CancellationToken ct)
        => IfHeld(id, leaseId, row => row.LeaseUntil = clock.GetUtcNow() + times.Hold);

    public Task<bool> FinishAsync(long id, Guid leaseId, string? resultKey, string? resultJson, CancellationToken ct)
        => IfHeld(id, leaseId, row =>
        {
            row.State = DrawState.Done;
            row.ResultKey = resultKey;
            row.ResultJson = resultJson;
        });

    public Task<bool> FailAsync(long id, Guid leaseId, DrawErrorKind errorKind, string error, CancellationToken ct)
        => IfHeld(id, leaseId, row =>
        {
            row.State = DrawState.Failed;
            row.ErrorKind = errorKind;
            row.Error = error;
        });

    public Task<bool> HandBackAsync(long id, Guid leaseId, bool browserFailed, CancellationToken ct)
        => IfHeld(id, leaseId, row =>
        {
            row.State = DrawState.Waiting;
            row.LeaseId = Guid.Empty;
            row.LeaseUntil = null;
            row.WaitingSince = clock.GetUtcNow();
            row.Attempts--;
            row.HandedBack |= browserFailed;
        });

    public Task CancelAsync(long id)
    {
        lock (_gate)
        {
            if (_rows.TryGetValue(id, out var row) && row.State is DrawState.Waiting or DrawState.Drawing)
            {
                row.State = DrawState.Cancelled;
                Changed(row);
            }
            return Task.CompletedTask;
        }
    }

    public Task<DrawJobState> ReadAsync(long id, CancellationToken ct)
    {
        lock (_gate)
        {
            if (!_rows.TryGetValue(id, out var row))
            {
                return Task.FromException<DrawJobState>(new InvalidOperationException($"No drawing {id}."));
            }
            FailIfSpent(row);
            return Task.FromResult(new DrawJobState(row.State, row.ResultKey, row.ResultJson, row.ErrorKind, row.Error));
        }
    }

    public Task RemoveAsync(long id)
    {
        lock (_gate)
        {
            if (_rows.Remove(id, out var row))
            {
                Changed(row);
            }
            return Task.CompletedTask;
        }
    }

    public async Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct)
    {
        var changed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            _waiters.Add((jobId, lane, changed));
        }
        var stop = CancellationTokenSource.CreateLinkedTokenSource(ct);
        try
        {
            await Task.WhenAny(changed.Task, Task.Delay(atMost, TimeProvider.System, stop.Token));
            ct.ThrowIfCancellationRequested();
        }
        finally
        {
            await stop.CancelAsync();
            stop.Dispose();
            lock (_gate)
            {
                _waiters.RemoveAll(w => w.Changed == changed);
            }
        }
    }

    private Task<bool> IfHeld(long id, Guid leaseId, Action<Row> change)
    {
        lock (_gate)
        {
            if (!_rows.TryGetValue(id, out var row) || row.State != DrawState.Drawing || row.LeaseId != leaseId)
            {
                return Task.FromResult(false);
            }
            change(row);
            Changed(row);
            return Task.FromResult(true);
        }
    }

    private bool IsPast(Row row) => row.Deadline <= clock.GetUtcNow();

    // The hold ran out and there is no attempt left.
    private void FailIfSpent(Row row)
    {
        if (row.State == DrawState.Drawing && row.LeaseUntil < clock.GetUtcNow() && row.Attempts >= DrawLimits.ATTEMPTS_MAX)
        {
            row.State = DrawState.Failed;
            row.ErrorKind = DrawErrorKind.TimedOut;
            row.Error = PlaywrightRenderEngine.TIMED_OUT;
            Changed(row);
        }
    }

    private void Changed(Row changedRow)
    {
        foreach (var waiter in _waiters.Where(w => w.Id == changedRow.Id || w.Lane == changedRow.Work.Lane))
        {
            waiter.Changed.TrySetResult();
        }
    }

    private sealed class Row
    {
        public required long Id { get; init; }

        public required DrawWork Work { get; init; }

        public DrawState State { get; set; } = DrawState.Waiting;

        public DateTimeOffset WaitingSince { get; set; }

        public DateTimeOffset Deadline { get; init; }

        public Guid LeaseId { get; set; }

        public DateTimeOffset? LeaseUntil { get; set; }

        public int Attempts { get; set; }

        public bool HandedBack { get; set; }

        public string? ResultKey { get; set; }

        public string? ResultJson { get; set; }

        public DrawErrorKind? ErrorKind { get; set; }

        public string? Error { get; set; }
    }
}
