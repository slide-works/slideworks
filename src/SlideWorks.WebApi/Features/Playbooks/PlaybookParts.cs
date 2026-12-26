using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// IPlaybookParts over the PlaybookParts and Pages tables (SW-1430 C3). A playbook with no rows is its own text alone (D19).
// Whether a page part is missing is worked out at read time from IPageAccess, never stored (D2).
[RegisterPerRequest(For = typeof(IPlaybookParts))]
public sealed class PlaybookParts(AppDbContext db, IPageAccess pageAccess, IPageFiles files, IDisplayDates dates, TimeProvider clock) : IPlaybookParts
{
    public async Task<IReadOnlyList<ResolvedPart>> ResolveAsync(ICurrentActor actor, string playbookId)
    {
        var playbook = await db.Playbooks.AsNoTracking().Where(p => p.Id == playbookId).Select(p => new { p.OwnerId, p.Prompt }).SingleAsync();
        return await ReadAsync(actor, playbookId, playbook.OwnerId, playbook.Prompt);
    }

    public async Task<IReadOnlyList<PlaybookPartView>> ViewsAsync(ICurrentActor actor, PlaybookRecord playbook)
    {
        var parts = await ReadAsync(actor, playbook.Id, playbook.OwnerId, playbook.Prompt);
        var counts = await files.CountsAsync([.. parts.Where(p => p.Kind == PlaybookPartKind.Page && p.Missing is null).Select(p => p.PageId!)]);
        return [.. parts.Select(p => View(p, counts))];
    }

    public async Task<IReadOnlyDictionary<string, PlaybookPartsSummary>> SummariesAsync(ICurrentActor actor, IReadOnlyCollection<string> playbookIds)
    {
        var rows = await db.PlaybookParts.AsNoTracking()
            .Where(p => playbookIds.Contains(p.PlaybookId))
            .Select(p => new SummaryRow(p.PlaybookId, p.Kind, p.PageId))
            .ToListAsync();
        var visible = await VisibleIdsAsync(actor, rows.Select(r => r.PageId));
        var counts = await files.CountsAsync([.. visible]);
        var byPlaybook = rows.GroupBy(r => r.PlaybookId).ToDictionary(g => g.Key);
        return playbookIds.ToDictionary(id => id, id => byPlaybook.TryGetValue(id, out var own)
            ? new PlaybookPartsSummary(
                own.Count(r => r.Kind == PlaybookPartKind.Page),
                own.Any(r => r.Kind == PlaybookPartKind.Prompt),
                own.Count(r => r.Kind == PlaybookPartKind.Page && !visible.Contains(r.PageId!)),
                // Row by row, so a page used twice counts twice; a missing page brings none.
                own.Sum(r => r.PageId is { } pageId && visible.Contains(pageId) ? counts[pageId].Count : 0))
            : new PlaybookPartsSummary(0, true, 0, 0));
    }

    public async Task<IReadOnlyList<PlaybookPageRef>> WriteAsync(ICurrentActor actor, PlaybookRecord playbook, IReadOnlyList<PlaybookPartWrite>? parts, bool makePagesPublic)
    {
        if (parts is null)
        {
            return [];
        }
        CheckShape(parts);
        var me = actor.PresenterId ?? throw new NotFoundException($"No playbook {playbook.Id}.");
        var existing = await db.PlaybookParts.AsNoTracking().Where(p => p.PlaybookId == playbook.Id).ToListAsync();
        var pageIds = parts.Where(p => p.Kind == PlaybookPartKind.Page).Select(p => p.PageId!).ToList();
        var distinct = pageIds.Distinct().ToList();
        var visible = await pageAccess.VisibleTo(actor).AsNoTracking().Where(p => distinct.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
        var already = existing.Where(p => p.PageId is not null).Select(p => p.PageId!).ToHashSet();
        if (distinct.FirstOrDefault(id => !visible.ContainsKey(id) && !already.Contains(id)) is { } unknown)
        {
            throw Refuse(PlaybookErrorCodes.PAGE_UNKNOWN, $"There's no page {unknown} you can use.");
        }

        var made = await CheckPrivatePagesAsync(playbook, me, distinct, visible, already, makePagesPublic);
        var names = existing.Where(p => p.PageId is not null).GroupBy(p => p.PageId!).ToDictionary(g => g.Key, g => g.First().PageName);
        await db.PlaybookParts.Where(p => p.PlaybookId == playbook.Id).ExecuteDeleteAsync();
        if (pageIds.Count > 0)
        {
            for (var position = 0; position < parts.Count; position++)
            {
                var part = parts[position];
                db.PlaybookParts.Add(new PlaybookPartRecord
                {
                    PlaybookId = playbook.Id,
                    Position = position,
                    Kind = part.Kind,
                    PageId = part.PageId,
                    PageName = StoredName(playbook, me, part.PageId, visible, names),
                });
            }
            await db.SaveChangesAsync();
        }
        return [.. made.Select(p => new PlaybookPageRef(p.Id, p.Name))];
    }

    public async Task CopyAsync(ICurrentActor actor, string fromId, string toId)
    {
        var sourceOwner = await db.Playbooks.AsNoTracking().Where(p => p.Id == fromId).Select(p => p.OwnerId).SingleAsync();
        var rows = await db.PlaybookParts.AsNoTracking().Where(p => p.PlaybookId == fromId).OrderBy(p => p.Position).ToListAsync();
        var ids = rows.Where(p => p.PageId is not null).Select(p => p.PageId!).Distinct().ToList();
        var visible = await pageAccess.VisibleTo(actor).AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Name);
        // The stored name is what the playbook's owner may see, so someone else's copy takes only the names of pages they can
        // open themselves.
        var keepStored = actor.PresenterId == sourceOwner;
        foreach (var row in rows)
        {
            var seen = row.PageId is { } pageId ? visible.GetValueOrDefault(pageId) : null;
            var name = keepStored ? row.PageName : seen;
            db.PlaybookParts.Add(new PlaybookPartRecord { PlaybookId = toId, Position = row.Position, Kind = row.Kind, PageId = row.PageId, PageName = name });
        }
        await db.SaveChangesAsync();
    }

    // A Public playbook can only use public pages. The owner's own pages that aren't refuse the save, or are made Public by
    // makePagesPublic, which is the owner's alone. Any other such page is refused when this save adds it; one the playbook
    // already holds stays. Returns the pages it made public, in part order.
    private async Task<IReadOnlyList<Pages.Data.PageRecord>> CheckPrivatePagesAsync(
        PlaybookRecord playbook, Guid me, List<string> pageIds, Dictionary<string, Pages.Data.PageRecord> visible, HashSet<string> already, bool makePagesPublic)
    {
        if (playbook.Visibility != Visibility.Public)
        {
            return [];
        }
        var notPublic = pageIds.Where(id => visible.TryGetValue(id, out var page) && page.Visibility != Visibility.Public).ToList();
        var own = me == playbook.OwnerId ? notPublic.Where(id => visible[id].OwnerId == me).ToList() : [];
        if (notPublic.Except(own).Any(id => !already.Contains(id)))
        {
            throw Refuse(PlaybookErrorCodes.PUBLIC_PAGES_ONLY, "This playbook is public, so it can only use public pages.");
        }
        if (own.Count == 0)
        {
            return [];
        }
        if (!makePagesPublic)
        {
            throw Refuse(PlaybookErrorCodes.PRIVATE_PAGES, PrivatePagesMessage.From([.. own.Select(id => visible[id].Name)]));
        }
        return await PagePublishing.MakePublicAsync(db, me, own, clock.GetUtcNow());
    }

    // The page's name when the saver and the playbook's owner can both see it, else the name it had before (D29). The owner
    // reads this name after losing the page, so an editor's save never puts in one the owner couldn't see: only the owner's
    // own and public pages are sure to be theirs to see.
    private static string? StoredName(
        PlaybookRecord playbook, Guid me, string? pageId, Dictionary<string, Pages.Data.PageRecord> visible, Dictionary<string, string?> names)
    {
        if (pageId is null)
        {
            return null;
        }
        return visible.TryGetValue(pageId, out var page) && (me == playbook.OwnerId || page.OwnerId == playbook.OwnerId || page.Visibility == Visibility.Public)
            ? page.Name
            : names.GetValueOrDefault(pageId);
    }

    private static void CheckShape(IReadOnlyList<PlaybookPartWrite> parts)
    {
        if (parts.Count > PageLimits.PARTS_MAX)
        {
            throw Invalid("A playbook can have up to 20 parts.");
        }
        if (parts.Count(p => p.Kind == PlaybookPartKind.Prompt) > 1)
        {
            throw Invalid("A playbook has its own text once.");
        }
        if (parts.Any(p => (p.Kind == PlaybookPartKind.Page) != !string.IsNullOrEmpty(p.PageId) || (p.Kind == PlaybookPartKind.Prompt && p.PageId is not null)))
        {
            throw Invalid("Each part is a page or the playbook's own text.");
        }
    }

    private async Task<List<ResolvedPart>> ReadAsync(ICurrentActor actor, string playbookId, Guid playbookOwnerId, string prompt)
    {
        var rows = await (
            from part in db.PlaybookParts.AsNoTracking()
            where part.PlaybookId == playbookId
            join page in db.Pages.AsNoTracking() on part.PageId equals page.Id into pageJoin
            from page in pageJoin.DefaultIfEmpty()
            join owner in db.Users.AsNoTracking() on page.OwnerId equals owner.Id into ownerJoin
            from owner in ownerJoin.DefaultIfEmpty()
            orderby part.Position
            select new ReadRow(
                part.Kind, part.PageId, part.PageName, page.ShortName, page.Name, (Guid?)page.OwnerId, owner.Name, (Visibility?)page.Visibility,
                (long?)page.Revision, page.Text, page.DeletedAt, page.VisibilityChangedAt, page.Purpose)).ToListAsync();
        if (rows.Count == 0)
        {
            return [OwnText(prompt)];
        }
        var visible = await VisibleIdsAsync(actor, rows.Select(r => r.PageId));
        var me = actor.PresenterId;
        var ownsPlaybook = me == playbookOwnerId;
        return [.. rows.Select(r => r.Kind == PlaybookPartKind.Prompt ? OwnText(prompt) : PageOf(r, me, ownsPlaybook, visible.Contains(r.PageId!)))];
    }

    // The pages among these that the reader can open, by the one access rule.
    private async Task<HashSet<string>> VisibleIdsAsync(ICurrentActor actor, IEnumerable<string?> pageIds)
    {
        var ids = pageIds.OfType<string>().Distinct().ToList();
        return [.. await pageAccess.VisibleTo(actor).Where(p => ids.Contains(p.Id)).Select(p => p.Id).ToListAsync()];
    }

    private static ResolvedPart OwnText(string prompt)
        => new(PlaybookPartKind.Prompt, null, null, null, null, null, null, null, prompt, null);

    // C10: a page the reader can't open keeps its name only for the playbook's owner, when it is deleted or was public before.
    // The short name is read live, so it shows only for a deleted page that the reader could still have read it from (D22).
    private ResolvedPart PageOf(ReadRow row, Guid? me, bool ownsPlaybook, bool visible)
    {
        var ownerName = row.OwnerId == me ? null : row.OwnerName;
        if (visible)
        {
            return new ResolvedPart(PlaybookPartKind.Page, row.PageId, row.ShortName, row.Name, row.OwnerId, ownerName, row.Visibility, row.Revision, row.Text, null, row.Purpose);
        }
        var since = row.DeletedAt ?? row.VisibilityChangedAt;
        if (ownsPlaybook && row.PageName is { } name && since is { } when)
        {
            var shortName = row.DeletedAt is not null && (row.OwnerId == me || row.Visibility == Visibility.Public) ? row.ShortName : null;
            return new ResolvedPart(
                PlaybookPartKind.Page, row.PageId, shortName, name, row.OwnerId, ownerName, null, null, null,
                new ResolvedPartMissing(row.DeletedAt is null ? "private" : "deleted", dates.Format(when)));
        }
        return new ResolvedPart(
            PlaybookPartKind.Page, row.PageId, null, null, row.OwnerId, ownerName, null, null, null, new ResolvedPartMissing("notShared", null));
    }

    private PlaybookPartView View(ResolvedPart part, IReadOnlyDictionary<string, PageFileCount> counts)
    {
        if (part.Kind == PlaybookPartKind.Prompt)
        {
            return new PlaybookPartView(PlaybookPartKind.Prompt, null, null, null, null, null, null, part.Text!.Length, null, null, null);
        }
        var missing = part.Missing is { } gone ? new PlaybookPartMissing(gone.Why, gone.Since) : null;
        var held = missing is null ? counts[part.PageId!] : null;
        return new PlaybookPartView(
            PlaybookPartKind.Page, part.PageId, part.ShortName, part.Name, part.OwnerName, part.Visibility, part.Revision, part.Text?.Length, missing,
            held?.Count, held?.Latest is { } latest ? dates.Ago(latest) : null, part.Purpose);
    }

    private static PlaybookRefusedException Invalid(string message) => Refuse(PlaybookErrorCodes.PARTS_INVALID, message);

    private static PlaybookRefusedException Refuse(string code, string message) => new(code, null, message);

    private sealed record SummaryRow(string PlaybookId, PlaybookPartKind Kind, string? PageId);

    private sealed record ReadRow(
        PlaybookPartKind Kind, string? PageId, string? PageName, string? ShortName, string? Name, Guid? OwnerId, string? OwnerName,
        Visibility? Visibility, long? Revision, string? Text, DateTimeOffset? DeletedAt, DateTimeOffset? VisibilityChangedAt, string? Purpose);
}
