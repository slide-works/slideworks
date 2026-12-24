using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPageQueries and IPageCommands for route and tool tests: answers the screen samples unless a test sets another answer,
// records its calls as "Method id" (the method without Async) in order, keeps the last argument each method received, and
// throws what a test hands to Refuse. The app, and so this fake, is shared by every test in a fixture: a test that calls
// Refuse, or sets an answer, puts it back when it is done.
public sealed class FakePages : IPageQueries, IPageCommands
{
    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];
    private readonly Dictionary<string, string> _lastIds = [];
    private Exception? _refusal;

    public PagesView List { get; set; } = PageScreenShapes.Sample<PagesView>(PageScreenShapes.LIST_FILE);

    // What Get, Create, Update and Duplicate answer.
    public PageEditorView Editor { get; set; } = PageScreenShapes.Sample<PageEditorView>(PageScreenShapes.EDITOR_FILE);

    public PageVisibilityView VisibilityAnswer { get; set; } = new(Visibility.Private, true, 1, [new PagePlaybookName("pbk_7Hq2xVm4Tn8K", "Sprint review")]);

    // What Resolve answers: by default the Editor as the one match. Set one with Candidates to answer an ambiguous short name.
    public PageResolution? Resolution { get; set; }

    // What Delete answers: every live playbook with a part on the page, the owner's own included (C6). From the sample's usedIn.
    public int MissingIn { get; set; } = PageScreenShapes.Sample<PageEditorView>(PageScreenShapes.EDITOR_FILE) is { UsedIn: var used } ? used.Yours.Count + used.Others : 0;

    // When set, SetVisibilityAsync throws it (and records nothing) while every other method still answers: the second step of a
    // create or update failing after the first succeeded. Put it back to null when the test is done.
    public Exception? SetVisibilityFailure { get; set; }

    public PageScope? LastScope { get; private set; }

    public string? LastQuery { get; private set; }

    public string? LastCursor { get; private set; }

    public PageWrite? LastWrite { get; private set; }

    public PagePatch? LastPatch { get; private set; }

    // The revision UpdateAsync last received: null is "the current one", as an agent leaves it out.
    public long? LastRevision { get; private set; }

    public Visibility? LastVisibility { get; private set; }

    public bool? LastConfirm { get; private set; }

    // The id (or short name, for Resolve) of the last call of each method, by method name without Async.
    public IReadOnlyDictionary<string, string> LastIds => _lastIds;

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePages>().AddSingleton<IPageQueries>(provider => provider.GetRequiredService<FakePages>())
            .AddSingleton<IPageCommands>(provider => provider.GetRequiredService<FakePages>());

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

    public Task<PagesView> ListAsync(ICurrentActor actor, PageScope scope, string? q, string? cursor)
    {
        LastScope = scope;
        LastQuery = q;
        LastCursor = cursor;
        return Task.FromResult(Answer("List", null, List));
    }

    public Task<PageEditorView> GetAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Get", id, Editor));

    public Task<PageResolution> ResolveAsync(ICurrentActor actor, string idOrShortName)
        => Task.FromResult(Answer("Resolve", idOrShortName, Resolution ?? new PageResolution(Editor, null)));

    public Task<PageEditorView> CreateAsync(ICurrentActor actor, PageWrite write)
    {
        LastWrite = write;
        return Task.FromResult(Answer("Create", write.ShortName, Editor));
    }

    public Task<PageEditorView> UpdateAsync(ICurrentActor actor, string id, PagePatch patch, long? revision)
    {
        LastPatch = patch;
        LastRevision = revision;
        return Task.FromResult(Answer("Update", id, Editor));
    }

    public Task<PageVisibilityView> SetVisibilityAsync(ICurrentActor actor, string id, Visibility visibility, bool confirm)
    {
        if (SetVisibilityFailure != null)
        {
            throw SetVisibilityFailure;
        }

        LastVisibility = visibility;
        LastConfirm = confirm;
        return Task.FromResult(Answer("SetVisibility", id, VisibilityAnswer));
    }

    public Task<int> DeleteAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Delete", id, MissingIn));

    public Task<PageEditorView> DuplicateAsync(ICurrentActor actor, string id) => Task.FromResult(Answer("Duplicate", id, Editor));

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
