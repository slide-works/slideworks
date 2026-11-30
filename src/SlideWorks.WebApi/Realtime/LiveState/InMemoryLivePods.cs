namespace SlideWorks.WebApi.Realtime.LiveState;

public sealed class InMemoryLivePods : ILivePods
{
    public string Id { get; } = Guid.NewGuid().ToString("N");

    public Task<IReadOnlySet<string>> AliveAsync(IReadOnlyCollection<string> podIds)
        => Task.FromResult<IReadOnlySet<string>>(podIds.Where(id => id == Id).ToHashSet(StringComparer.Ordinal));
}
