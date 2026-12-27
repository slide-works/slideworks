using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Polls;

// The activity for the phones that ask at the same time (SW-11 C9): every phone reads it when the screen changes, and it is
// the same for all of one deck, session and language, so it is built once for them.
//
// A request joins only a build that hasn't started to read, so it never gets the state from before it asked. A key has at
// most one build running and one waiting, and nothing is kept once a build is done. A failed build fails those who waited
// for it and nobody else. Only the activity is shared: what is a guest's own is read by each request. The clock is as of the
// build, so the caller restamps it. A singleton: a build opens a scope of its own, because the requests that wait share it.
[RegisterSingleton]
public sealed class GuestActivities(IServiceScopeFactory scopes)
{
    private readonly Lock _gate = new();
    private readonly Dictionary<(string Deck, Guid Session, string? Language), Build> _latest = [];

    // IAudienceActivity.ForSessionAsync, shared.
    public Task<PollActivity?> ForSessionAsync(string deckId, Guid sessionId, string? language)
    {
        var key = (deckId, sessionId, language);
        lock (_gate)
        {
            _latest.TryGetValue(key, out var build);
            if (build is { Started: false })
            {
                return build.Activity;
            }
            Task before = build?.Activity ?? Task.FromResult<PollActivity?>(null);
            var next = new Build();
            // On the pool, so that those who ask while it is queued share it, and none holds a thread while SQLite reads.
            next.Activity = Task.Run(() => BuildAfterAsync(key, next, before));
            _latest[key] = next;
            return next.Activity;
        }
    }

    private async Task<PollActivity?> BuildAfterAsync((string Deck, Guid Session, string? Language) key, Build build, Task before)
    {
        // Its failure is for those who waited for it, not for this one.
        await before.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        lock (_gate)
        {
            build.Started = true;
        }
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<IAudienceActivity>().ForSessionAsync(key.Deck, key.Session, key.Language);
        }
        finally
        {
            lock (_gate)
            {
                if (_latest.TryGetValue(key, out var latest) && latest == build)
                {
                    _latest.Remove(key);
                }
            }
        }
    }

    private sealed class Build
    {
        public bool Started { get; set; }

        public Task<PollActivity?> Activity { get; set; } = Task.FromResult<PollActivity?>(null);
    }
}
