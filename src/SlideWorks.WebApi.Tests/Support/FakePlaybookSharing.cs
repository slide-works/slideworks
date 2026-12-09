using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPlaybookSharing for route tests: answers the screen samples unless a test sets another answer, records its calls as
// "Method id" (the method without Async; PublicAsync adds whether the actor is signed in; SetAsync the level and viewers),
// keeps the last update it received, and throws what a test hands to Refuse. The app, and so this fake, is shared by
// every test in a fixture: a test that calls Refuse, or sets an answer, puts it back when it is done.
public sealed class FakePlaybookSharing : IPlaybookSharing
{
    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];
    private readonly Dictionary<string, string> _lastIds = [];
    private Exception? _refusal;

    public PlaybookSharingView Sharing { get; set; } = PlaybookScreenShapes.Sample<PlaybookSharingView>(PlaybookScreenShapes.SHARING_FILE);

    public PlaybookPublicView Page { get; set; } = PlaybookScreenShapes.Sample<PlaybookPublicView>(PlaybookScreenShapes.PUBLIC_FILE);

    public PlaybookSharingUpdate? LastUpdate { get; private set; }

    // The id of the last call of each method, by method name without Async.
    public IReadOnlyDictionary<string, string> LastIds => _lastIds;

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePlaybookSharing>().AddSingleton<IPlaybookSharing>(provider => provider.GetRequiredService<FakePlaybookSharing>());

    // Every call from now on throws error and records nothing; null accepts calls again.
    public void Refuse(Exception? error)
    {
        lock (_gate)
        {
            _refusal = error;
        }
    }

    // The calls answered so far, in order.
    public IReadOnlyList<string> Calls()
    {
        lock (_gate)
        {
            return [.. _calls];
        }
    }

    public Task<PlaybookSharingView> GetAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Get", id, $"Get {id}", Sharing));

    // Records "Set id level a@x,b@y".
    public Task<PlaybookSharingView> SetAsync(ICurrentActor actor, string id, PlaybookSharingUpdate update)
    {
        LastUpdate = update;
        return Task.FromResult(Answer("Set", id, $"Set {id} {update.Level} {string.Join(',', update.Viewers ?? [])}", Sharing));
    }

    // Records "Public id signedIn" or "Public id signedOut".
    public Task<PlaybookPublicView> PublicAsync(ICurrentActor actor, string id)
        => Task.FromResult(Answer("Public", id, $"Public {id} {(actor.IsSignedIn ? "signedIn" : "signedOut")}", Page));

    public Task UseAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Use", id, $"Use {id}", true));

    private T Answer<T>(string method, string id, string call, T answer)
    {
        lock (_gate)
        {
            if (_refusal != null)
            {
                throw _refusal;
            }
            _calls.Add(call);
            _lastIds[method] = id;
            return answer;
        }
    }
}
