namespace SlideWorks.WebApi.Realtime.LiveState;

// ILiveStore for one process: today's behaviour, no Redis. One lock guards the table; entries expire against TimeProvider.
public sealed class InMemoryLiveStore(TimeProvider clock) : ILiveStore
{
    // One counter for every key and never reset, so a version is never issued twice (a recreated key cannot match a stale holder).
    private long _versions;
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.Ordinal);

    public Task<LiveValue<T>?> GetAsync<T>(string key)
    {
        lock (_gate)
        {
            var entry = Find(key);
            return Task.FromResult(entry?.Json is { } json ? new LiveValue<T>(LiveJson.Deserialize<T>(json), entry.Version) : null);
        }
    }

    public Task<long> SetAsync<T>(string key, T value, TimeSpan ttl)
    {
        var json = LiveJson.Serialize(value);
        lock (_gate)
        {
            var entry = Touch(key, ttl);
            entry.Json = json;
            entry.Version = Interlocked.Increment(ref _versions);
            return Task.FromResult(entry.Version);
        }
    }

    public Task<bool> SetIfAbsentAsync<T>(string key, T value, TimeSpan ttl)
    {
        var json = LiveJson.Serialize(value);
        lock (_gate)
        {
            if (Find(key) is not null)
            {
                return Task.FromResult(false);
            }
            var entry = Touch(key, ttl);
            entry.Json = json;
            entry.Version = Interlocked.Increment(ref _versions);
            return Task.FromResult(true);
        }
    }

    public async Task<bool> CompareAndSetAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
        => await CompareAndSetVersionAsync(key, expectedVersion, value, ttl) != 0;

    public Task<long> CompareAndSetVersionAsync<T>(string key, long expectedVersion, T value, TimeSpan ttl)
    {
        var json = LiveJson.Serialize(value);
        lock (_gate)
        {
            if ((Find(key)?.Version ?? 0) != expectedVersion)
            {
                return Task.FromResult(0L);
            }
            var entry = Touch(key, ttl);
            entry.Json = json;
            entry.Version = Interlocked.Increment(ref _versions);
            return Task.FromResult(entry.Version);
        }
    }

    public Task<bool> DeleteAsync(string key)
    {
        lock (_gate)
        {
            var found = Find(key) is not null;
            _entries.Remove(key);
            return Task.FromResult(found);
        }
    }

    public Task<long> IncrementAsync(string key, long delta, TimeSpan ttl)
    {
        lock (_gate)
        {
            var entry = Touch(key, ttl);
            entry.Counter += delta;
            return Task.FromResult(entry.Counter);
        }
    }

    public Task<long> HashIncrementAsync(string key, string field, long delta, TimeSpan ttl)
    {
        lock (_gate)
        {
            var hash = Touch(key, ttl).Hash;
            hash[field] = hash.GetValueOrDefault(field) + delta;
            return Task.FromResult(hash[field]);
        }
    }

    public Task<IReadOnlyDictionary<string, long>> HashGetAllAsync(string key)
    {
        lock (_gate)
        {
            return Task.FromResult<IReadOnlyDictionary<string, long>>(Find(key) is { } entry ? new Dictionary<string, long>(entry.Hash) : new Dictionary<string, long>());
        }
    }

    public Task<IReadOnlyDictionary<string, long>> HashDrainAsync(string key)
    {
        lock (_gate)
        {
            var drained = Find(key) is { } entry ? new Dictionary<string, long>(entry.Hash) : new Dictionary<string, long>();
            _entries.Remove(key);
            return Task.FromResult<IReadOnlyDictionary<string, long>>(drained);
        }
    }

    public Task<bool> SetAddAsync(string key, string member, TimeSpan ttl)
    {
        lock (_gate)
        {
            return Task.FromResult(Touch(key, ttl).Set.Add(member));
        }
    }

    public Task<bool> SetRemoveAsync(string key, string member)
    {
        lock (_gate)
        {
            var removed = Find(key) is { } entry && entry.Set.Remove(member);
            if (removed && _entries[key].Set.Count == 0)
            {
                _entries.Remove(key); // Redis deletes a set when its last member goes.
            }
            return Task.FromResult(removed);
        }
    }

    public Task<IReadOnlyList<string>> SetMembersAsync(string key)
    {
        lock (_gate)
        {
            return Task.FromResult<IReadOnlyList<string>>(Find(key) is { } entry ? [.. entry.Set] : []);
        }
    }

    public Task<long> SetCountAsync(string key)
    {
        lock (_gate)
        {
            return Task.FromResult<long>(Find(key)?.Set.Count ?? 0);
        }
    }

    // The live entry for the key, or null when it is absent or its TTL has passed (an expired entry is dropped here).
    private Entry? Find(string key)
    {
        if (!_entries.TryGetValue(key, out var entry))
        {
            return null;
        }
        if (entry.ExpiresAt <= clock.GetUtcNow())
        {
            _entries.Remove(key);
            return null;
        }
        return entry;
    }

    // The entry for a write: created when absent, with its expiry moved to now + ttl.
    private Entry Touch(string key, TimeSpan ttl)
    {
        if (ttl <= TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(nameof(ttl), "Every live write carries a TTL.");
        }
        var entry = Find(key);
        if (entry is null)
        {
            entry = new Entry();
            _entries[key] = entry;
        }
        entry.ExpiresAt = clock.GetUtcNow() + ttl;
        return entry;
    }

    private sealed class Entry
    {
        public string? Json { get; set; }

        public long Version { get; set; }

        public long Counter { get; set; }

        public readonly Dictionary<string, long> Hash = new(StringComparer.Ordinal);

        public readonly HashSet<string> Set = new(StringComparer.Ordinal);

        public DateTimeOffset ExpiresAt { get; set; }
    }
}
