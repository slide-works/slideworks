using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages;

// IPageQueries and IPageCommands over the database (SW-1430 C2). Visibility is IPageAccess's, the counts PageUsage's. Every
// write runs in one transaction: owner, then revision, then validation, then the rows. A refusal writes nothing.
[RegisterPerRequest(For = typeof(IPageQueries))]
[RegisterPerRequest(For = typeof(IPageCommands))]
public sealed class Pages(
    AppDbContext db,
    IPageAccess access,
    IPageFiles files,
    IPageFileSaves fileSaves,
    IPublicUrls urls,
    IDisplayDates dates,
    TimeProvider clock) : IPageQueries, IPageCommands
{
    private const int PAGE_SIZE = 50;
    private const string SHORT_NAME_INDEX = "IX_Pages_OwnerId_ShortName";
    private const string COPY_SUFFIX = " (copy)";
    private const int COPY_NAME_CUT = PageLimits.NAME_MAX - 7;

    public async Task<PagesView> ListAsync(ICurrentActor actor, PageScope scope, string? q, string? cursor)
    {
        var offset = PageCursor.Read(cursor);
        var me = actor.PresenterId;
        var query = access.VisibleTo(actor);
        query = scope switch
        {
            PageScope.Yours => query.Where(p => p.OwnerId == me),
            PageScope.Public => query.Where(p => p.OwnerId != me && p.Visibility == Visibility.Public),
            _ => query,
        };
        if (!string.IsNullOrWhiteSpace(q))
        {
            var needle = q.Trim().ToLower();
            query = query.Where(p => p.Name.ToLower().Contains(needle) || p.ShortName.ToLower().Contains(needle) || p.Purpose.ToLower().Contains(needle)
                || db.Users.Any(u => u.Id == p.OwnerId && u.Name.ToLower().Contains(needle)));
        }
        var sources = await Slim(query
            .OrderBy(p => p.OwnerId == me ? 0 : 1).ThenByDescending(p => p.UpdatedAt).ThenBy(p => p.Id)
            .Skip(offset).Take(PAGE_SIZE + 1)).ToListAsync();
        var more = sources.Count > PAGE_SIZE;
        var rows = await RowsAsync(actor, more ? sources[..PAGE_SIZE] : sources);
        return new PagesView(rows, more ? PageCursor.Write(offset + PAGE_SIZE) : null);
    }

    public async Task<PageEditorView> GetAsync(ICurrentActor actor, string id)
        => await EditorAsync(actor, await access.FindVisibleAsync(actor, id) ?? throw NotFound(id));

    public async Task<PageResolution> ResolveAsync(ICurrentActor actor, string idOrShortName)
    {
        if (idOrShortName.StartsWith(PageRecord.ID_PREFIX, StringComparison.Ordinal))
        {
            var found = await access.FindVisibleAsync(actor, idOrShortName) ?? throw NotFound(idOrShortName);
            return new PageResolution(await EditorAsync(actor, found), null);
        }
        var matches = await Slim(access.VisibleTo(actor).Where(p => p.ShortName == idOrShortName)).ToListAsync();
        if (matches.Count == 0)
        {
            throw NotFound(idOrShortName);
        }
        if (matches.Count > 1)
        {
            return new PageResolution(null, await RowsAsync(actor, matches));
        }
        var only = await access.FindVisibleAsync(actor, matches[0].Id) ?? throw NotFound(idOrShortName);
        return new PageResolution(await EditorAsync(actor, only), null);
    }

    public async Task<PageEditorView> CreateAsync(ICurrentActor actor, PageWrite write)
    {
        var me = actor.PresenterId ?? throw NotFound("page");
        var name = write.Name.Trim();
        var purpose = write.Purpose.Trim();
        PageValidation.Check(name, write.ShortName, purpose, write.Text);
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (await ShortNameTakenAsync(me, write.ShortName, null))
        {
            throw Taken(write.ShortName);
        }
        var now = clock.GetUtcNow();
        var record = New(actor, me, name, write.ShortName, purpose, write.Text, now);
        db.Pages.Add(record);
        await SaveAsync(write.ShortName);
        if (write.Files is not null)
        {
            await fileSaves.SetAsync(actor, record.Id, write.Files);
        }
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    public async Task<PageEditorView> UpdateAsync(ICurrentActor actor, string id, PagePatch patch, long? revision)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        // Saves of one page take turns, so its revision and its files are read and written by one save at a time.
        await db.LockAsync($"page:{id}");
        var record = await EditableAsync(actor, id);
        if ((revision ?? record.Revision) != record.Revision)
        {
            throw new PageRefusedException(PageErrorCodes.REVISION_STALE, null, "This page changed after you opened it.");
        }
        var name = patch.Name?.Trim() ?? record.Name;
        var shortName = patch.ShortName ?? record.ShortName;
        var purpose = patch.Purpose?.Trim() ?? record.Purpose;
        var text = patch.Text ?? record.Text;
        PageValidation.Check(name, shortName, purpose, text);
        if (shortName != record.ShortName && await ShortNameTakenAsync(record.OwnerId, shortName, record.Id))
        {
            throw Taken(shortName);
        }
        record.Name = name;
        record.ShortName = shortName;
        record.Purpose = purpose;
        record.Text = text;
        record.Revision++;
        record.UpdatedAt = clock.GetUtcNow();
        record.UpdatedByName = actor.Name ?? "";
        record.UpdatedVia = actor.Via;
        await SaveAsync(shortName);
        if (patch.Files is not null)
        {
            await fileSaves.SetAsync(actor, record.Id, patch.Files);
        }
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    public async Task<PageVisibilityView> SetVisibilityAsync(ICurrentActor actor, string id, Visibility visibility, bool confirm)
    {
        // Named comes with its list, through the sharing routes; this switch knows Private and Public only.
        if (visibility == Visibility.Named)
        {
            throw new BadRequestException("visibility: must be private or public");
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        var record = await OwnedAsync(actor, id);
        if (visibility == record.Visibility)
        {
            return new PageVisibilityView(visibility, true, 0, []);
        }
        var othersLosing = 0;
        List<PlaybookRecord> madePrivate = [];
        if (visibility == Visibility.Private)
        {
            var uses = await PageUsage.ShownAsync(db, [id]);
            othersLosing = uses.Count(u => u.PlaybookOwnerId != record.OwnerId);
            var ownPublic = uses.Where(u => u.PlaybookOwnerId == record.OwnerId && u.PlaybookVisibility == Visibility.Public).Select(u => u.PlaybookId).ToList();
            madePrivate = await db.Playbooks.Where(p => ownPublic.Contains(p.Id)).OrderBy(p => p.Name).ToListAsync();
        }
        var named = madePrivate.Select(p => new PagePlaybookName(p.Id, p.Name)).ToList();
        if (!confirm)
        {
            return new PageVisibilityView(visibility, false, othersLosing, named);
        }
        // VisibilityChangedAt says when a page last went to or left Public (C10), not Private to Named or back.
        if (record.Visibility == Visibility.Public || visibility == Visibility.Public)
        {
            record.VisibilityChangedAt = clock.GetUtcNow();
        }
        record.Visibility = visibility;
        foreach (var playbook in madePrivate)
        {
            playbook.Visibility = Visibility.Private;
        }
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new PageVisibilityView(visibility, true, othersLosing, named);
    }

    public async Task<int> DeleteAsync(ICurrentActor actor, string id)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var record = await OwnedAsync(actor, id);
        var missingIn = await PageUsage.MissingInAsync(db, id);
        record.DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return missingIn;
    }

    public async Task<PageEditorView> DuplicateAsync(ICurrentActor actor, string id)
    {
        var me = actor.PresenterId ?? throw NotFound(id);
        await using var transaction = await db.Database.BeginTransactionAsync();
        var source = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        var taken = await db.Pages.AsNoTracking().Where(p => p.OwnerId == me && p.DeletedAt == null).Select(p => p.ShortName).ToListAsync();
        var shortName = FreeCopyName(source.ShortName, [.. taken]);
        var name = (source.Name.Length > COPY_NAME_CUT ? source.Name[..COPY_NAME_CUT] : source.Name) + COPY_SUFFIX;
        var record = New(actor, me, name, shortName, source.Purpose, source.Text, clock.GetUtcNow());
        db.Pages.Add(record);
        await SaveAsync(shortName);
        await fileSaves.CopyAsync(actor, source.Id, record.Id);
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    // The first of "{short}-copy", "{short}-copy-2", ... not in use, the short part cut so the whole stays within 40
    // characters and no hyphen is left dangling.
    private static string FreeCopyName(string shortName, HashSet<string> taken)
    {
        var n = 1;
        while (true)
        {
            var suffix = n == 1 ? "-copy" : $"-copy-{n}";
            var head = shortName.Length + suffix.Length > PageLimits.SHORT_NAME_MAX
                ? shortName[..(PageLimits.SHORT_NAME_MAX - suffix.Length)].TrimEnd('-')
                : shortName;
            var candidate = head + suffix;
            if (!taken.Contains(candidate))
            {
                return candidate;
            }
            n++;
        }
    }

    // The tracked row of a page that is the actor's to delete or publish: a page they can't see is NotFound, one they can see
    // but don't own is NotOwner.
    private async Task<PageRecord> OwnedAsync(ICurrentActor actor, string id)
    {
        var seen = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        return access.IsOwner(actor, seen) ? await TrackedAsync(id) : throw NotOwner();
    }

    // The same for a page the actor may save.
    private async Task<PageRecord> EditableAsync(ICurrentActor actor, string id)
    {
        var seen = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        return await access.CanEditAsync(actor, seen) ? await TrackedAsync(id) : throw NotOwner();
    }

    // FindVisibleAsync does not track, so the row to change is loaded again.
    private async Task<PageRecord> TrackedAsync(string id)
        => await db.Pages.SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null) ?? throw NotFound(id);

    private static PageRefusedException NotOwner()
        => new(PageErrorCodes.NOT_OWNER, null, "Only the owner can change this page. Duplicate it to make your own copy.");

    private static PageRecord New(ICurrentActor actor, Guid owner, string name, string shortName, string purpose, string text, DateTimeOffset now) => new()
    {
        Id = PageRecord.ID_PREFIX + DeckIds.New(),
        OwnerId = owner,
        Name = name,
        ShortName = shortName,
        Purpose = purpose,
        Text = text,
        Visibility = Visibility.Private,
        CreatedAt = now,
        UpdatedAt = now,
        UpdatedByName = actor.Name ?? "",
        UpdatedVia = actor.Via,
    };

    private async Task<bool> ShortNameTakenAsync(Guid owner, string shortName, string? except)
        => await db.Pages.AnyAsync(p => p.OwnerId == owner && p.ShortName == shortName && p.DeletedAt == null && p.Id != except);

    private async Task SaveAsync(string shortName)
    {
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, SHORT_NAME_INDEX))
        {
            throw Taken(shortName);
        }
    }

    private async Task<PageEditorView> EditorAsync(ICurrentActor actor, PageRecord record)
    {
        var me = actor.PresenterId;
        var isOwner = me == record.OwnerId;
        var owner = isOwner ? null : await db.Users.AsNoTracking().Where(u => u.Id == record.OwnerId).Select(u => u.Name).SingleAsync();
        var uses = await PageUsage.ShownAsync(db, [record.Id]);
        var via = record.UpdatedVia == ActorVia.Mcp ? "MCP" : "the web";
        return new PageEditorView(
            record.Id, record.Name, record.ShortName, record.Purpose, record.Text, record.Visibility, record.Revision,
            await access.CanEditAsync(actor, record), owner, PageUsage.UsedIn(uses, record.Id, me),
            dates.Format(record.CreatedAt), $"{dates.Ago(record.UpdatedAt)}, {record.UpdatedByName} via {via}",
            $"{urls.Base}/playbooks/pages/{record.Id}", new Uri(urls.Base).Host, await files.ListAsync(record.Id),
            Source(isOwner), isOwner, Through: null,
            isOwner ? (await SharingCountQueries.PagesAsync(db, [record.Id]))[record.Id] : null);
    }

    private static string Source(bool isOwner) => isOwner ? "yours" : "public";

    // The columns a row needs; Text is never loaded for a list, its length is worked out in the query.
    private static IQueryable<RowSource> Slim(IQueryable<PageRecord> query) => query.AsNoTracking().Select(p =>
        new RowSource(p.Id, p.OwnerId, p.ShortName, p.Name, p.Purpose, p.Visibility, p.UpdatedAt, p.Text.Length));

    private async Task<List<PageRowView>> RowsAsync(ICurrentActor actor, IReadOnlyList<RowSource> sources)
    {
        var me = actor.PresenterId;
        var owners = sources.Select(r => r.OwnerId).Distinct().ToList();
        var names = await db.Users.AsNoTracking().Where(u => owners.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        var uses = await PageUsage.ShownAsync(db, [.. sources.Select(s => s.Id)]);
        var counts = await files.CountsAsync([.. sources.Select(s => s.Id)]);
        // TODO: Source "shared" and Through are fixed until the page access rule reads people and team grants.
        var shared = await SharingCountQueries.PagesAsync(db, [.. sources.Where(s => s.OwnerId == me).Select(s => s.Id)]);
        return [.. sources.Select(s => new PageRowView(
            s.Id, s.ShortName, s.Name, s.Purpose, s.Visibility, me == s.OwnerId ? null : names[s.OwnerId],
            PageUsage.Counts(uses, s.Id, me), s.Length, dates.Ago(s.UpdatedAt), counts[s.Id].Count,
            CanEdit: me == s.OwnerId, Through: null, me == s.OwnerId ? shared[s.Id] : null, Source(me == s.OwnerId)))];
    }

    private sealed record RowSource(string Id, Guid OwnerId, string ShortName, string Name, string Purpose, Visibility Visibility, DateTimeOffset UpdatedAt, int Length);

    private static NotFoundException NotFound(string id) => new($"No page {id}.");

    private static PageRefusedException Taken(string shortName)
        => new(PageErrorCodes.SHORT_NAME_TAKEN, "shortName", $"You already have a page called {shortName}.");
}
