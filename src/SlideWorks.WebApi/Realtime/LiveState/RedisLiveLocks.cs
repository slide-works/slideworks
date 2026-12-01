using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveLocks on Redis: SET NX PX with a token (this pod's id plus a Guid), renewed and released by token in Lua so a pod never
// touches a lock another pod took after its lease lapsed. Waiting polls; no pub/sub, so a missed message cannot hang a waiter.
// Redis TTLs run on real time, so the waits, polls and timers that keep them alive do too (TimeProvider.System), whatever
// clock the app is given: a fake clock that stood still would let every lease lapse.
public sealed class RedisLiveLocks : ILiveLocks, IAsyncDisposable
{
    private readonly RedisCalls _redis;
    private readonly ILivePods _pods;
    private readonly LiveLockTiming _timing;
    private readonly ILogger<RedisLiveLocks> _logger;

    private const string RENEW = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end return 0";

    private const string RELEASE = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0";

    private static readonly TimeSpan POLL = TimeSpan.FromMilliseconds(25);

    private readonly CancellationTokenSource _stopped = new();
    private int _disposed;

    public RedisLiveLocks(RedisCalls redis, ILivePods pods, LiveLockTiming timing, ILogger<RedisLiveLocks> logger)
    {
        _redis = redis;
        _pods = pods;
        _timing = timing;
        _logger = logger;
    }

    public async Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        var key = _redis.KeyOf($"lock:{name}");
        var token = $"{_pods.Id}:{Guid.NewGuid():N}";
        using var limit = new CancellationTokenSource(_timing.WaitLimit, TimeProvider.System);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
        try
        {
            while (!await _redis.RunAsync(db => db.StringSetAsync(key, token, _timing.Lease, When.NotExists)))
            {
                await Task.Delay(POLL, TimeProvider.System, linked.Token);
            }
        }
        catch (OperationCanceledException) when (limit.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            throw new LiveUnavailableException($"Waited {_timing.WaitLimit.TotalSeconds:0.#} s for lock {name}.", null);
        }
        return new Held(this, name, key, token);
    }

    // The pod is going away: renewals stop and nothing is released, so the leases lapse as a dead pod's do.
    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            await _stopped.CancelAsync();
            _stopped.Dispose();
        }
    }

    private sealed class Held : IAsyncDisposable
    {
        private readonly RedisLiveLocks _owner;
        private readonly string _name;
        private readonly string _key;
        private readonly string _token;
        private readonly CancellationTokenSource _renewing;
        private readonly Task _renewal;
        private int _released;

        public Held(RedisLiveLocks owner, string name, string key, string token)
        {
            _owner = owner;
            _name = name;
            _key = key;
            _token = token;
            _renewing = CancellationTokenSource.CreateLinkedTokenSource(owner._stopped.Token);
            _renewal = Task.Run(() => RenewAsync(_renewing.Token), CancellationToken.None);
        }

        public async ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref _released, 1) != 0)
            {
                return;
            }
            await _renewing.CancelAsync();
            await _renewal;
            _renewing.Dispose();
            try
            {
                await _owner._redis.RunAsync(db => db.ScriptEvaluateAsync(RELEASE, [(RedisKey)_key], [_token]));
            }
            catch (LiveUnavailableException e)
            {
                // The lease lapses on its own; a release that cannot reach Redis must not fail the work the lock guarded.
                _owner._logger.LogWarning(e, "Releasing lock {Name} failed; its lease will lapse.", _name);
            }
        }

        private async Task RenewAsync(CancellationToken ct)
        {
            using var timer = new PeriodicTimer(_owner._timing.RenewEvery, TimeProvider.System);
            try
            {
                while (await timer.WaitForNextTickAsync(ct))
                {
                    if (!await RenewOnceAsync())
                    {
                        return;
                    }
                }
            }
            catch (OperationCanceledException)
            {
                // Disposed, or the pod is stopping.
            }
        }

        // False when the lock is no longer ours: renewing stops, and the holder cannot be told (no fencing), so it is logged.
        private async Task<bool> RenewOnceAsync()
        {
            try
            {
                var renewed = (long)await _owner._redis.RunAsync(db => db.ScriptEvaluateAsync(RENEW, [(RedisKey)_key], [_token, (long)_owner._timing.Lease.TotalMilliseconds]));
                if (renewed == 0)
                {
                    _owner._logger.LogError("Lock {Name} lapsed or was taken by another pod while it was held; its holder's writes are no longer exclusive.", _name);
                }
                return renewed != 0;
            }
            catch (LiveUnavailableException e)
            {
                _owner._logger.LogWarning(e, "Renewing lock {Name} failed; will try again.", _name);
                return true;
            }
        }
    }
}
