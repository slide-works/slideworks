using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// IPlaybooks answering the screen samples, whatever is asked, so the routes, the MCP tools and the app can be built
// against finished shapes. It stores nothing.
// TODO: the real store replaces these samples
[RegisterPerRequest(For = typeof(IPlaybooks))]
public sealed class Playbooks : IPlaybooks
{
    public Task<PlaybooksView> ListAsync(ICurrentActor actor) => Task.FromResult(PlaybookSamples.Read<PlaybooksView>(PlaybookSamples.LIST));

    public Task<PlaybookEditorView> GetAsync(ICurrentActor actor, string id) => Editor();

    public Task<PlaybookEditorView> CreateAsync(ICurrentActor actor, PlaybookWrite write) => Editor();

    public Task<PlaybookEditorView> UpdateAsync(ICurrentActor actor, string id, PlaybookPatch patch, long? revision) => Editor();

    public Task DeleteAsync(ICurrentActor actor, string id) => Task.CompletedTask;

    public Task<PlaybookEditorView> DuplicateAsync(ICurrentActor actor, string id) => Editor();

    public async Task<PlaybookResolution> ResolveAsync(ICurrentActor actor, string idOrShortName) => new(await Editor(), null);

    private static Task<PlaybookEditorView> Editor() => Task.FromResult(PlaybookSamples.Read<PlaybookEditorView>(PlaybookSamples.EDITOR));
}
