using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

[RegisterPerRequest(For = typeof(IPlaybookCounts))]
public sealed class PlaybookCounts(IPlaybookAccess playbooks, IPageAccess pages) : IPlaybookCounts
{
    public async Task<PlaybookCountsView> CountsAsync(ICurrentActor actor)
        => new(await playbooks.VisibleTo(actor).CountAsync(), await pages.VisibleTo(actor).CountAsync());
}
