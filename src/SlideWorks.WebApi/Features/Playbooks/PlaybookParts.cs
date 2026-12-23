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
// Whether a page part is missing is worked out at read time from the page, never stored (D2).
[RegisterPerRequest(For = typeof(IPlaybookParts))]
public sealed class PlaybookParts(AppDbContext db, IPageAccess pageAccess, IPageFiles files, IDisplayDates dates, TimeProvider clock) : IPlaybookParts
{
    public async Task<IReadOnlyList<ResolvedPart>> ResolveAsync(ICurrentActor actor, string playbookId)
    {
        var prompt = await db.Playbooks.AsNoTracking().Where(p => p.Id == playbookId).Select(p => p.Prompt).SingleAsync();
        return await ReadAsync(actor, playbookId, prompt);
    }

    public async Task<IReadOnlyList<PlaybookPartView>> ViewsAsync(ICurrentActor actor, PlaybookRecord playbook)
    {
        var parts = await ReadAsync(actor, playbook.Id, playbook.Prompt);
        var counts = await files.CountsAsync([.. parts.Where(p => p.Kind == PlaybookPartKind.Page && p.Missing is null).Select(p => p.PageId!)]);
        return [.. parts.Select(p => View(p, counts))];
    }

    public async Task<IReadOnlyDictionary<string, PlaybookPartsSummary>> SummariesAsync(ICurrentActor actor, IReadOnlyCollection<string> playbookIds)
    {
        var me = actor.PresenterId;
        var rows = await (
            from part in db.PlaybookParts.AsNoTracking()
            where playbookIds.Contains(part.PlaybookId)
            join page in db.Pages.AsNoTracking() on part.PageId equals page.Id into pageJoin
            from page in pageJoin.DefaultIfEmpty()
            select new SummaryRow(part.PlaybookId, part.Kind, part.PageId, page.DeletedAt, (Visibility?)page.Visibility, (Guid?)page.OwnerId)).ToListAsync();
        var shown = rows.Where(r => r.Kind == PlaybookPartKind.Page && !IsMissing(r.DeletedAt, r.Visibility, r.OwnerId, me));
        var counts = await files.CountsAsync([.. shown.Select(r => r.PageId!).Distinct()]);
        var byPlaybook = rows.GroupBy(r => r.PlaybookId).ToDictionary(g => g.Key);
        return playbookIds.ToDictionary(id => id, id => byPlaybook.TryGetValue(id, out var own)
            ? new PlaybookPartsSummary(
                own.Count(r => r.Kind == PlaybookPartKind.Page),
                own.Any(r => r.Kind == PlaybookPartKind.Prompt),
                own.Count(r => r.Kind == PlaybookPartKind.Page && IsMissing(r.DeletedAt, r.Visibility, r.OwnerId, me)),
                // Row by row, so a page used twice counts twice; a missing page brings none.
                own.Sum(r => r.PageId is { } pageId && !IsMissing(r.DeletedAt, r.Visibility, r.OwnerId, me) ? counts[pageId].Count : 0))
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

        var made = await CheckPrivatePagesAsync(playbook, me, distinct, visible, makePagesPublic);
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
                    PageName = StoredName(part.PageId, visible, names),
                });
            }
            await db.SaveChangesAsync();
        }
        return [.. made.Select(p => new PlaybookPageRef(p.Id, p.Name))];
    }

    public async Task CopyAsync(string fromId, string toId)
    {
        var rows = await db.PlaybookParts.AsNoTracking().Where(p => p.PlaybookId == fromId).OrderBy(p => p.Position).ToListAsync();
        foreach (var row in rows)
        {
            db.PlaybookParts.Add(new PlaybookPartRecord { PlaybookId = toId, Position = row.Position, Kind = row.Kind, PageId = row.PageId, PageName = row.PageName });
        }
        await db.SaveChangesAsync();
    }

    // A Public playbook can only use public pages. Returns the pages it made public (makePagesPublic), in part order.
    private async Task<IReadOnlyList<Pages.Data.PageRecord>> CheckPrivatePagesAsync(
        PlaybookRecord playbook, Guid me, List<string> pageIds, Dictionary<string, Pages.Data.PageRecord> visible, bool makePagesPublic)
    {
        if (playbook.Visibility != Visibility.Public)
        {
            return [];
        }
        var privateIds = pageIds.Where(id => visible.TryGetValue(id, out var page) && page.Visibility == Visibility.Private).ToList();
        if (privateIds.Count == 0)
        {
            return [];
        }
        if (!makePagesPublic)
        {
            throw Refuse(PlaybookErrorCodes.PRIVATE_PAGES, PrivatePagesMessage.From([.. privateIds.Select(id => visible[id].Name)]));
        }
        return await PagePublishing.MakePublicAsync(db, me, privateIds, clock.GetUtcNow());
    }

    // The page's name when the saver can see it, else the name it had when last saved (D29).
    private static string? StoredName(string? pageId, Dictionary<string, Pages.Data.PageRecord> visible, Dictionary<string, string?> names)
    {
        if (pageId is null)
        {
            return null;
        }
        return visible.TryGetValue(pageId, out var page) ? page.Name : names.GetValueOrDefault(pageId);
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

    private async Task<List<ResolvedPart>> ReadAsync(ICurrentActor actor, string playbookId, string prompt)
    {
        var me = actor.PresenterId;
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
                (long?)page.Revision, page.Text, page.DeletedAt, page.VisibilityChangedAt)).ToListAsync();
        if (rows.Count == 0)
        {
            return [OwnText(prompt)];
        }
        return [.. rows.Select(r => r.Kind == PlaybookPartKind.Prompt ? OwnText(prompt) : PageOf(r, me))];
    }

    private static ResolvedPart OwnText(string prompt)
        => new(PlaybookPartKind.Prompt, null, null, null, null, null, null, null, prompt, null);

    private ResolvedPart PageOf(ReadRow row, Guid? me)
    {
        var ownerName = row.OwnerId == me ? null : row.OwnerName;
        if (!IsMissing(row.DeletedAt, row.Visibility, row.OwnerId, me))
        {
            return new ResolvedPart(PlaybookPartKind.Page, row.PageId, row.ShortName, row.Name, row.OwnerId, ownerName, row.Visibility, row.Revision, row.Text, null);
        }
        var deleted = row.DeletedAt is not null;
        var since = row.DeletedAt ?? row.VisibilityChangedAt
            ?? throw new InvalidOperationException($"Page {row.PageId} is missing for the reader but has neither DeletedAt nor VisibilityChangedAt.");
        var name = row.PageName
            ?? throw new InvalidOperationException($"Part of page {row.PageId} has no stored PageName, so a missing part can't say what it was.");
        return new ResolvedPart(
            PlaybookPartKind.Page, row.PageId, row.ShortName, name, row.OwnerId, ownerName, null, null, null,
            new ResolvedPartMissing(deleted ? "deleted" : "private", dates.Format(since)));
    }

    // Part visibility (C1): a page part shows when the page is live and Public or the reader's own.
    private static bool IsMissing(DateTimeOffset? deletedAt, Visibility? visibility, Guid? ownerId, Guid? reader)
        => deletedAt is not null || (visibility != Visibility.Public && (reader is null || ownerId != reader));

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
            held?.Count, held?.Latest is { } latest ? dates.Ago(latest) : null);
    }

    private static PlaybookRefusedException Invalid(string message) => Refuse(PlaybookErrorCodes.PARTS_INVALID, message);

    private static PlaybookRefusedException Refuse(string code, string message) => new(code, null, message);

    private sealed record SummaryRow(string PlaybookId, PlaybookPartKind Kind, string? PageId, DateTimeOffset? DeletedAt, Visibility? Visibility, Guid? OwnerId);

    private sealed record ReadRow(
        PlaybookPartKind Kind, string? PageId, string? PageName, string? ShortName, string? Name, Guid? OwnerId, string? OwnerName,
        Visibility? Visibility, long? Revision, string? Text, DateTimeOffset? DeletedAt, DateTimeOffset? VisibilityChangedAt);
}
