using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

[RegisterPerRequest(For = typeof(IPlaybookTemplateWarnings))]
public sealed class PlaybookTemplateWarnings(IPlaybookTemplateUsability usability, AppDbContext db) : IPlaybookTemplateWarnings
{
    public async Task<PlaybookTemplateWarning?> ForAsync(ICurrentActor actor, PlaybookRecord playbook, IReadOnlyList<string> viewers)
    {
        if (playbook.Access == DeckSharing.Private || string.IsNullOrEmpty(playbook.TemplateRef) || viewers.Count == 0)
        {
            return null;
        }
        var templateRef = playbook.TemplateRef;
        // One lookup for every viewer's account: a viewer who owns the template can use it, so is not named.
        var ids = await db.Users.AsNoTracking().Where(u => viewers.Contains(u.Email)).Select(u => new { u.Id, u.Email }).ToListAsync();
        var idByEmail = ids.GroupBy(u => ViewerEmails.Normalize(u.Email)).ToDictionary(g => g.Key, g => g.First().Id, StringComparer.Ordinal);
        var people = new List<string>();
        foreach (var email in viewers)
        {
            Guid? userId = idByEmail.TryGetValue(email, out var id) ? id : null;
            if (!await usability.CanUseAsync(email, userId, templateRef, CancellationToken.None))
            {
                people.Add(email);
            }
        }
        if (people.Count == 0)
        {
            return null;
        }

        var describe = await usability.ForActorAsync(actor, templateRef, CancellationToken.None);
        var canShare = actor.PresenterId is { } me
            && await db.Templates.AsNoTracking().AnyAsync(t => t.Id == templateRef && t.OwnerId == me && t.ArchivedAt == null);
        return new PlaybookTemplateWarning(templateRef, describe?.Name ?? templateRef, people, canShare);
    }
}
