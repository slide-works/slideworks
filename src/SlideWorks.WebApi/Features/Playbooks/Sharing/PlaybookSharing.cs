using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// IPlaybookSharing answering the screen samples, whatever is asked. It stores nothing.
// TODO: the real store replaces these samples
[RegisterPerRequest(For = typeof(IPlaybookSharing))]
public sealed class PlaybookSharing : IPlaybookSharing
{
    public Task<PlaybookSharingView> GetAsync(ICurrentActor actor, string id) => Sharing();

    public Task<PlaybookSharingView> SetAsync(ICurrentActor actor, string id, PlaybookSharingUpdate update) => Sharing();

    public Task<PlaybookPublicView> PublicAsync(ICurrentActor actor, string id)
        => Task.FromResult(PlaybookSamples.Read<PlaybookPublicView>(PlaybookSamples.PUBLIC));

    public Task UseAsync(ICurrentActor actor, string id) => Task.CompletedTask;

    private static Task<PlaybookSharingView> Sharing() => Task.FromResult(PlaybookSamples.Read<PlaybookSharingView>(PlaybookSamples.SHARING));
}
