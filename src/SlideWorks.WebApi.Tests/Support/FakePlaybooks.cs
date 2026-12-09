using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPlaybooks for route and tool tests: answers the screen samples unless a test sets another answer, records its calls
// as "Method id" (the method without Async) in order, keeps the last argument each method received, and throws what a
// test hands to Refuse. The app, and so this fake, is shared by every test in a fixture: a test that calls Refuse, or sets
// an answer, puts it back when it is done.
public sealed class FakePlaybooks : IPlaybooks
{
    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];
    private readonly Dictionary<string, string> _lastIds = [];
    private Exception? _refusal;

    public PlaybooksView List { get; set; } = PlaybookScreenShapes.Sample<PlaybooksView>(PlaybookScreenShapes.LIST_FILE);

    // What Get, Create, Update and Duplicate answer.
    public PlaybookEditorView Editor { get; set; } = PlaybookScreenShapes.Sample<PlaybookEditorView>(PlaybookScreenShapes.EDITOR_FILE);

    // What Resolve answers: by default the Editor as the one match. Set one with Candidates to answer an ambiguous short name.
    public PlaybookResolution? Resolution { get; set; }

    public PlaybookWrite? LastWrite { get; private set; }

    public PlaybookPatch? LastPatch { get; private set; }

    // The revision UpdateAsync last received: null is "the current one", as an agent leaves it out.
    public long? LastRevision { get; private set; }

    // The id (or short name, for Resolve) of the last call of each method, by method name without Async.
    public IReadOnlyDictionary<string, string> LastIds => _lastIds;

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePlaybooks>().AddSingleton<IPlaybooks>(provider => provider.GetRequiredService<FakePlaybooks>());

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

    public Task<PlaybooksView> ListAsync(ICurrentActor actor) => Task.FromResult(Answer("List", null, List));

    public Task<PlaybookEditorView> GetAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Get", id, Editor));

    public Task<PlaybookEditorView> CreateAsync(ICurrentActor actor, PlaybookWrite write)
    {
        LastWrite = write;
        return Task.FromResult(Answer("Create", write.ShortName, Editor));
    }

    public Task<PlaybookEditorView> UpdateAsync(ICurrentActor actor, string id, PlaybookPatch patch, long? revision)
    {
        LastPatch = patch;
        LastRevision = revision;
        return Task.FromResult(Answer("Update", id, Editor));
    }

    public Task DeleteAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Delete", id, true));

    public Task<PlaybookEditorView> DuplicateAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Duplicate", id, Editor));

    public Task<PlaybookResolution> ResolveAsync(ICurrentActor actor, string idOrShortName)
        => Task.FromResult(Answer("Resolve", idOrShortName, Resolution ?? new PlaybookResolution(Editor, null)));

    private T Answer<T>(string method, string? id, T answer)
    {
        lock (_gate)
        {
            if (_refusal != null)
            {
                throw _refusal;
            }
            _calls.Add(id == null ? method : $"{method} {id}");
            if (id != null)
            {
                _lastIds[method] = id;
            }
            return answer;
        }
    }
}
