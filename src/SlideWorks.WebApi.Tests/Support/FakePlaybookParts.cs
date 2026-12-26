using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPlaybookParts for route tests: answers the playbook-editor sample's four parts, with the page texts the sample's lengths
// are worked out from, and records its calls as "Method id".
public sealed class FakePlaybookParts : IPlaybookParts
{
    // The text of house-deck-rules, as pages.json's length for that row counts it.
    public const string HOUSE_TEXT = "## House rules\n- No more than 10 slides. One idea per slide.\n- Titles say the point, e.g. \"Checkout is 20% faster\", not \"Performance\".\n- Speaker notes on every slide: who did the work, and where each number came from.\n- Plain words. Spell out an acronym the first time.";

    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];

    public static PlaybookEditorView EditorSample => PlaybookScreenShapes.Sample<PlaybookEditorView>(PlaybookScreenShapes.EDITOR_FILE);

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePlaybookParts>().AddSingleton<IPlaybookParts>(provider => provider.GetRequiredService<FakePlaybookParts>());

    // The editor sample's parts as the resolver gives them to PromptJoin: each live page with its text, the own text, and the
    // missing page without one.
    public static IReadOnlyList<ResolvedPart> SampleResolved()
    {
        var editor = EditorSample;
        var sprintText = PageScreenShapes.Sample<SlideWorks.WebApi.Features.Pages.Views.PageEditorView>(PageScreenShapes.EDITOR_FILE).Text;
        return [.. editor.Parts.Select(part => new ResolvedPart(
            part.Kind, part.PageId, part.ShortName, part.Name, null, part.Owner, part.Visibility, part.Revision,
            TextOf(part, editor.Prompt, sprintText),
            part.Missing is { } missing ? new ResolvedPartMissing(missing.Why, missing.Since) : null, part.Purpose))];
    }

    private static string? TextOf(PlaybookPartView part, string ownText, string sprintText)
    {
        if (part.Kind == PlaybookPartKind.Prompt)
        {
            return ownText;
        }
        if (part.Missing is not null)
        {
            return null;
        }
        return part.ShortName == "house-deck-rules" ? HOUSE_TEXT : sprintText;
    }

    // What Resolve answers: the editor sample's parts unless a test sets others (it puts them back). Additive, for the page
    // owners' ids that the sample leaves null.
    public IReadOnlyList<ResolvedPart>? Resolved { get; set; }

    public IReadOnlyList<string> Calls()
    {
        lock (_gate)
        {
            return [.. _calls];
        }
    }

    public Task<IReadOnlyList<ResolvedPart>> ResolveAsync(ICurrentActor actor, string playbookId)
        => Task.FromResult(Record("Resolve", playbookId, Resolved ?? SampleResolved()));

    public Task<IReadOnlyList<PlaybookPartView>> ViewsAsync(ICurrentActor actor, PlaybookRecord playbook)
        => Task.FromResult(Record("Views", playbook.Id, EditorSample.Parts));

    public Task<IReadOnlyDictionary<string, PlaybookPartsSummary>> SummariesAsync(ICurrentActor actor, IReadOnlyCollection<string> playbookIds)
        => Task.FromResult(Record<IReadOnlyDictionary<string, PlaybookPartsSummary>>("Summaries", null, playbookIds.ToDictionary(id => id, _ => new PlaybookPartsSummary(3, true, 1, 2))));

    public Task<IReadOnlyList<PlaybookPageRef>> WriteAsync(ICurrentActor actor, PlaybookRecord playbook, IReadOnlyList<PlaybookPartWrite>? parts, bool makePagesPublic)
        => Task.FromResult(Record<IReadOnlyList<PlaybookPageRef>>("Write", playbook.Id, []));

    public Task CopyAsync(ICurrentActor actor, string fromId, string toId) => Task.FromResult(Record("Copy", fromId, true));

    private T Record<T>(string method, string? id, T answer)
    {
        lock (_gate)
        {
            _calls.Add(id == null ? method : $"{method} {id}");
        }
        return answer;
    }
}
