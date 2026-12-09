using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// IPlaybookSharing over the database, as TemplateSharing is for a template. Only the owner reads or changes who may use a
// playbook; anyone else gets the same 404 as for a playbook that does not exist. The viewer list is kept whatever the
// level, so going from named people to the link and back keeps the names; IPlaybookAccess grants access from it only while
// the level is Named or Link. Sharing is not an edit: it leaves the revision and the last-edit stamp alone (D24). It never
// changes the template's sharing (D23); the warning only says who can't use it.
[RegisterPerRequest(For = typeof(IPlaybookSharing))]
public sealed class PlaybookSharing(
    AppDbContext db,
    IPlaybookAccess access,
    IPlaybookTemplateWarnings warnings,
    IPlaybookTemplateUsability usability,
    IPublicUrls urls) : IPlaybookSharing
{
    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    public async Task<PlaybookSharingView> GetAsync(ICurrentActor actor, string id)
    {
        var me = Me(actor, id);
        var record = await db.Playbooks.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.OwnerId == me && p.DeletedAt == null) ?? throw NotFound(id);
        return await ViewAsync(actor, record);
    }

    // A Viewers that is null keeps the list as it is; any list replaces it.
    public async Task<PlaybookSharingView> SetAsync(ICurrentActor actor, string id, PlaybookSharingUpdate update)
    {
        var me = Me(actor, id);
        if (!Enum.IsDefined(update.Level))
        {
            throw new BadRequestException(SharingService.LEVEL_INVALID);
        }

        await using var transaction = await db.Database.BeginTransactionAsync();
        var record = await db.Playbooks.SingleOrDefaultAsync(p => p.Id == id && p.OwnerId == me && p.DeletedAt == null) ?? throw NotFound(id);
        var current = await db.PlaybookViewers.Where(v => v.PlaybookId == id).ToListAsync();
        var next = update.Viewers == null ? null : ViewerEmails.NormalizeAll(update.Viewers, actor.Email);

        record.Access = update.Level;
        if (next != null)
        {
            var removed = current.Where(v => !next.Contains(ViewerEmails.Normalize(v.Email), StringComparer.Ordinal) || v.Email != ViewerEmails.Normalize(v.Email)).ToList();
            var added = next.Where(email => current.All(v => v.Email != email)).ToList();
            db.PlaybookViewers.RemoveRange(removed);
            db.PlaybookViewers.AddRange(added.Select(email => new PlaybookViewer { PlaybookId = id, Email = email }));
        }
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return await ViewAsync(actor, record);
    }

    public async Task<PlaybookPublicView> PublicAsync(ICurrentActor actor, string id)
    {
        _ = Me(actor, id);
        var record = await access.FindVisibleAsync(actor, id)
            ?? await db.Playbooks.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null && p.Access == DeckSharing.Link)
            ?? throw NotFound(id);
        var owner = await db.Users.AsNoTracking().Where(u => u.Id == record.OwnerId).Select(u => u.Name).SingleOrDefaultAsync() ?? "";
        var inputs = (JsonSerializer.Deserialize<List<PlaybookInput>>(record.InputsJson, JSON) ?? [])
            .Select(i => new PlaybookPublicInput(i.Name, i.Required)).ToList();
        var template = await usability.ForActorAsync(actor, record.TemplateRef, CancellationToken.None);
        return new PlaybookPublicView(record.Id, record.Name, owner, record.Purpose, inputs, template?.Name, record.Prompt);
    }

    public async Task UseAsync(ICurrentActor actor, string id)
    {
        var me = Me(actor, id);
        var email = actor.Email is { } own ? ViewerEmails.Normalize(own) : throw NotFound(id);
        await using var transaction = await db.Database.BeginTransactionAsync();
        var record = await db.Playbooks.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null) ?? throw NotFound(id);
        if (record.OwnerId == me)
        {
            return;
        }
        if (record.Access == DeckSharing.Private)
        {
            throw NotFound(id);
        }

        var listed = (await db.PlaybookViewers.AsNoTracking().Where(v => v.PlaybookId == id).Select(v => v.Email).ToListAsync())
            .Any(e => ViewerEmails.Normalize(e) == email);
        if (record.Access == DeckSharing.Named && !listed)
        {
            throw NotFound(id);
        }
        if (!listed)
        {
            db.PlaybookViewers.Add(new PlaybookViewer { PlaybookId = id, Email = email });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
    }

    private async Task<PlaybookSharingView> ViewAsync(ICurrentActor actor, PlaybookRecord record)
    {
        var stored = await db.PlaybookViewers.AsNoTracking().Where(v => v.PlaybookId == record.Id).Select(v => v.Email).ToListAsync();
        var viewers = stored.Select(ViewerEmails.Normalize).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        var warning = await warnings.ForAsync(actor, record, viewers);
        return new PlaybookSharingView(record.Access, viewers, urls.Base + "/pb/" + record.Id, warning);
    }

    private static Guid Me(ICurrentActor actor, string id) => actor.PresenterId ?? throw NotFound(id);

    private static NotFoundException NotFound(string id) => new($"No playbook '{id}'.");
}
