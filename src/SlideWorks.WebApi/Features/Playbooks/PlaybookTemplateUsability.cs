using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// A built-in is usable by anyone. An uploaded template is usable when it has a published version, is not archived, and
// the person owns it or it is not Private and lists their email as a viewer row: the same test as Templates.ListForAsync.
[RegisterPerRequest(For = typeof(IPlaybookTemplateUsability))]
public sealed class PlaybookTemplateUsability(ITemplates templates, AppDbContext db) : IPlaybookTemplateUsability
{
    public async Task<TemplateUsability?> ForActorAsync(ICurrentActor actor, string? templateRef, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(templateRef))
        {
            return null;
        }
        var resolved = await templates.FindAsync(templateRef, null, ct);
        var name = resolved?.Template.Label ?? templateRef;
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : "";
        if (await CanUseAsync(email, actor.PresenterId, templateRef, ct))
        {
            return new TemplateUsability(templateRef, name, true, null);
        }
        return new TemplateUsability(templateRef, name, false, await ReasonAsync(templateRef, resolved is not null, ct));
    }

    public async Task<bool> CanUseAsync(string email, Guid? userId, string templateRef, CancellationToken ct)
    {
        if (await templates.FindAsync(templateRef, null, ct) is not { } resolved)
        {
            return false;
        }
        if (resolved.BuiltIn)
        {
            return true;
        }
        var record = await db.Templates.AsNoTracking().SingleOrDefaultAsync(t => t.Id == templateRef, ct);
        if (record is null || record.ArchivedAt is not null)
        {
            return false;
        }
        if (userId is { } me && record.OwnerId == me)
        {
            return true;
        }
        if (record.Access == DeckSharing.Private)
        {
            return false;
        }
        var normalized = ViewerEmails.Normalize(email);
        var viewers = await db.TemplateViewers.AsNoTracking().Where(v => v.TemplateId == templateRef).Select(v => v.Email).ToListAsync(ct);
        return viewers.Any(v => ViewerEmails.Normalize(v) == normalized);
    }

    private async Task<string> ReasonAsync(string templateRef, bool found, CancellationToken ct)
    {
        if (!found)
        {
            return "missing";
        }
        var archived = await db.Templates.AsNoTracking().Where(t => t.Id == templateRef).Select(t => t.ArchivedAt).SingleOrDefaultAsync(ct);
        return archived is not null ? "archived" : "notShared";
    }
}
