using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.Core;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Decks.Folders.Views;
using SlideWorks.WebApi.Features.Decks.Mcp;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Look;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks;

// The presenter's reads: the decks library and the deck page (K4), and the list_decks and get_deck_url tools (K6). Every
// read is an AsNoTracking projection, deleted slides never count or show, and time labels are formatted here from
// TimeProvider. The deck page is for the owner and for people with write access (C4, C5): anyone else, readers included,
// gets 404 "Deck not found".
//
// What a caller is told of a deck's parent, and so the level and counts they see, is decided here (SW-1922 C3): they have
// the parent when they own it or it is shared with them by name. A person who has only the deck inside is told nothing of
// it, and sees the deck's own level and counts, except that a deck anyone with the link can open reads as link.
[RegisterPerRequest]
public class DeckQueries(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IPublicUrls urls,
    JoinViews joinViews,
    IDeckLooks looks,
    ITemplates templates,
    IDeckFileViews deckFiles,
    IStoredSlideChecks storedChecks,
    IDisplayDates dates,
    IDeckSources sources,
    IAvatars avatars)
{
    public const int ACTIVITY_MAX = 50;

    public async Task<DecksLibraryView> LibraryAsync()
    {
        var presenterId = PresenterId();
        var connected = await db.AgentTokens.AsNoTracking().AnyAsync(t => t.PresenterId == presenterId && t.RevokedAt == null);
        var folders = await FoldersAsync(presenterId);
        var (own, shared) = await RowsAsync(presenterId, await PlacementsAsync(presenterId, folders));
        return new DecksLibraryView(own, shared, folders, new ConnectAgent(!connected, urls.AdvertisedMcp));
    }

    public async Task<DeckPageView> PageAsync(string deckId)
    {
        await RequireEditorAsync(deckId);
        var isOwner = await access.IsOwnerAsync(deckId, actor);
        var canComment = await access.CanCommentAsync(deckId, actor);
        var deck = await db.RequireDeckAsync(deckId, tracking: false);
        var standing = await StandingAsync(deck);
        var slides = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .ToListAsync();
        var entries = await activity.ListAsync(deckId, ACTIVITY_MAX);
        var template = await templates.ForDeckAsync(deck, CancellationToken.None);
        var findings = await storedChecks.CheckAsync(deckId, [.. Enumerable.Range(1, slides.Count)], CancellationToken.None);
        // One read for the owner and everyone in the log.
        var userIds = entries.Select(e => e.ActorUserId).OfType<Guid>().Append(deck.OwnerId).Distinct().ToList();
        var users = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id);
        return new DeckPageView(
            deck.Id,
            deck.Slug,
            deck.Title,
            deck.Author,
            deck.Revision,
            IsOwner: isOwner,
            CanEdit: true,
            CanComment: canComment,
            Access: isOwner ? "owner" : "write",
            DeckLinks.Play(deck.Id, deck.Slug),
            await joinViews.ForAsync(deck),
            standing.Sharing,
            DeckParts.Read(deck),
            looks.PageOf(deck, template),
            slides.Select(slide => DeckPageSlide.From(deck, slide, template)).ToList(),
            entries.Select(entry => ActivityRow.From(
                entry,
                dates.Ago(entry.At),
                isOwner,
                actor.PresenterId,
                entry.ActorUserId is { } id && users.TryGetValue(id, out var user) ? avatars.For(user) : null)).ToList(),
            findings,
            deck.TalkMinutes,
            users[deck.OwnerId].Name,
            avatars.For(users[deck.OwnerId]),
            isOwner ? await DecksInsideAsync(deckId) : [],
            await deckFiles.ForDeckAsync(deckId));
    }

    // Where one deck the caller can open stands for them: what get_deck and the deck page say beyond its content.
    public async Task<DeckStanding> StandingAsync(Deck deck)
    {
        var presenterId = PresenterId();
        var reach = (await sources.ReachAsync([deck.Id])).GetValueOrDefault(deck.Id) ?? throw new NotFoundException(DeckReader.NOT_FOUND);
        // A parent in Trash isn't read, so the deck inside it stands as top level.
        var parent = await db.Decks.AsNoTracking().Where(d => d.Id == deck.ParentId).Select(d => new { d.Id, d.OwnerId }).SingleOrDefaultAsync();
        var hasParent = parent != null && await sources.IsInLibraryAsync(parent.Id, presenterId, actor.Email);
        var isOwner = deck.OwnerId == presenterId;
        var viewerCount = await db.DeckViewers.AsNoTracking().CountAsync(v => v.DeckId == deck.Id);
        var teamCount = await ListedTeams().CountAsync(g => g.DeckId == deck.Id);
        var placement = (await PlacementsAsync(presenterId, await FoldersAsync(presenterId))).GetValueOrDefault(deck.Id);
        return new DeckStanding(
            Shown(isOwner || (hasParent && reach.MadeFromParentId == parent!.Id), reach, SharingSummary.From(deck.Sharing, viewerCount, teamCount)),
            hasParent ? parent!.Id : null,
            // The family's folder is the parent's (C3).
            hasParent ? null : placement.FolderId,
            placement.Pinned,
            HiddenParent: isOwner && parent != null && !hasParent);
    }

    // list_decks: the decks the agent's presenter owns, newest change first, then every deck shared with them by name,
    // view-only ones too (access "read", D22), newest change first, with absolute player links. Their own folders come
    // with them; nobody else's folders or pins do (D13). A deck at level private is not listed for a person it names.
    public async Task<ListDecksResult> ListForAgentAsync()
    {
        var presenterId = PresenterId();
        var folders = await FoldersAsync(presenterId);
        var (own, shared) = await RowsAsync(presenterId, await PlacementsAsync(presenterId, folders));
        return new(
            own.Select(row => ListedDeck.From(row, urls.Deck(row.Id, row.Slug)))
                .Concat(shared.Select(row => ListedDeck.From(row, urls.Deck(row.Id, row.Slug))))
                .ToList(),
            folders);
    }

    // get_deck_url: the absolute player link, to one slide (#n) or one step of it (#n.s) when given. Slide is 1-based
    // among the live slides; step runs from 0 to the slide's steps.
    public async Task<GetDeckUrlResult> UrlAsync(string deckId, int? slide, int? step)
    {
        await RequireEditorAsync(deckId);
        var deck = await db.RequireDeckAsync(deckId, tracking: false);
        if (slide == null)
        {
            return step == null
                ? new GetDeckUrlResult(urls.Deck(deck.Id, deck.Slug))
                : throw new BadRequestException("step: needs a slide");
        }
        var live = db.Slides.AsNoTracking().Where(s => s.DeckId == deckId && s.DeletedAt == null);
        var steps = await live.Where(s => s.Position == slide - 1).Select(s => (int?)s.Steps).SingleOrDefaultAsync();
        if (steps == null)
        {
            throw new BadRequestException($"slide: no slide {slide}; the deck has {await live.CountAsync()}");
        }
        if (step < 0 || step > steps)
        {
            throw new BadRequestException($"step: slide {slide} has steps 0 to {steps}");
        }
        return new GetDeckUrlResult(urls.Deck(deck.Id, deck.Slug, slide, step));
    }

    private Guid PresenterId() => actor.PresenterId ?? throw new InvalidOperationException("Reading decks needs a signed-in caller.");

    private async Task RequireEditorAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    // The team grants a deck's list shows and counts: not removed, and the team still in the directory. They stay listed
    // while the directory is off (D17). It says nothing about who gets in.
    private IQueryable<DeckGroupGrant> ListedTeams()
        => db.DeckGroupGrants.Where(g => g.RemovedAt == null && db.DirectoryGroups.Any(t => t.Id == g.GroupId && t.DeletedAt == null));

    // The caller's live folders, by name ignoring case, then id (C3).
    private async Task<IReadOnlyList<DeckFolderView>> FoldersAsync(Guid presenterId)
    {
        var folders = await db.DeckFolders.AsNoTracking()
            .Where(f => f.OwnerId == presenterId && f.DeletedAt == null)
            .Select(f => new DeckFolderView(f.Id, f.Name))
            .ToListAsync();
        return [.. folders.OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase).ThenBy(f => f.Id, StringComparer.Ordinal)];
    }

    // Where the caller keeps each deck they have filed or pinned, by deck id. A folder that isn't one of their live ones reads
    // as no folder.
    private async Task<IReadOnlyDictionary<string, (string? FolderId, bool Pinned)>> PlacementsAsync(Guid presenterId, IReadOnlyList<DeckFolderView> folders)
    {
        var live = folders.Select(f => f.Id).ToHashSet(StringComparer.Ordinal);
        var placements = await db.DeckPlacements.AsNoTracking().Where(p => p.UserId == presenterId).ToListAsync();
        return placements.ToDictionary(
            p => p.DeckId,
            p => (p.FolderId != null && live.Contains(p.FolderId) ? p.FolderId : null, p.PinnedAt != null));
    }

    // The rows of the library: the caller's own decks, and the decks of others that IDeckSources.NamedToAsync names them
    // on, each newest change first. Who each deck is open to is read once for the whole answer, so the number of reads
    // doesn't grow with the number of decks.
    private async Task<(IReadOnlyList<DeckRow> Own, IReadOnlyList<SharedDeckRow> Shared)> RowsAsync(
        Guid presenterId, IReadOnlyDictionary<string, (string? FolderId, bool Pinned)> placements)
    {
        var named = string.IsNullOrWhiteSpace(actor.Email)
            ? new Dictionary<string, NamedGrant>(StringComparer.Ordinal)
            : await sources.NamedToAsync(actor.Email);
        var namedIds = named.Keys.ToList();
        var own = await ReadDecksAsync(db.Decks.Where(d => d.OwnerId == presenterId), db.ActivityEntries);
        // A deck's files are its editors' business, and one shared with the caller may be theirs only to read: its latest
        // change is the latest that isn't about a file.
        var shared = await ReadDecksAsync(
            db.Decks.Where(d => namedIds.Contains(d.Id) && d.OwnerId != presenterId),
            db.ActivityEntries.Where(e => !e.Summary.StartsWith(DeckFileWrites.ACTIVITY_PREFIX)));
        var reach = await sources.ReachAsync([.. own.Concat(shared).Select(d => d.Id)]);
        var ownIds = own.Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        var library = shared.Select(d => d.Id).Concat(ownIds).ToHashSet(StringComparer.Ordinal);
        // Which of the parents the caller doesn't have are live: one in Trash is no parent at all.
        var missingIds = own.Select(d => d.ParentId).OfType<string>().Where(id => !library.Contains(id)).Distinct().ToList();
        var hidden = await db.Decks.AsNoTracking().Where(d => missingIds.Contains(d.Id)).Select(d => d.Id).ToListAsync();

        DeckRow Row(ReadDeck d, bool isOwn)
        {
            var parentId = d.ParentId != null && library.Contains(d.ParentId) ? d.ParentId : null;
            var sharing = Shown(isOwn || (parentId != null && reach[d.Id].MadeFromParentId == parentId), reach[d.Id], SharingSummary.From(d.Sharing, d.ViewerCount, d.TeamCount));
            var placement = placements.GetValueOrDefault(d.Id);
            return new DeckRow(
                d.Id,
                d.Slug,
                d.Title,
                d.Subtitle,
                d.SlideCount,
                d.LastChange == null ? null : LastChange.From(d.LastChange, isOwn),
                sharing.Level,
                sharing.ViewerCount,
                dates.Ago(d.UpdatedAt),
                DeckLinks.Play(d.Id, d.Slug),
                sharing.TeamCount,
                parentId,
                // The family's folder is the parent's (C3).
                FolderId: parentId == null ? placement.FolderId : null,
                placement.Pinned,
                d.UpdatedAt,
                HiddenParentId: isOwn && d.ParentId != null && hidden.Contains(d.ParentId) ? d.ParentId : null);
        }

        var ownerIds = shared.Select(d => d.OwnerId).Distinct().ToList();
        var owners = await db.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id);
        // A deck deleted since its row was read has no reach, and drops out.
        return (
            own.Where(d => reach.ContainsKey(d.Id)).Select(d => Row(d, isOwn: true)).ToList(),
            shared.Where(d => reach.ContainsKey(d.Id))
                .Select(d => SharedDeckRow.From(
                    Row(d, isOwn: false),
                    owners[d.OwnerId].Name,
                    avatars.For(owners[d.OwnerId]),
                    named[d.Id].Access == DeckViewerAccess.Write ? "write" : "read",
                    named[d.Id].Through,
                    canTakeOut: d.ParentId != null && ownIds.Contains(d.ParentId)))
                .ToList());
    }

    private async Task<IReadOnlyList<ReadDeck>> ReadDecksAsync(IQueryable<Deck> decks, IQueryable<ActivityEntryRow> entries)
    {
        var listedTeams = ListedTeams();
        return await decks.AsNoTracking()
            .OrderByDescending(d => d.UpdatedAt)
            // Ties keep one order, so a move the caller can't see never swaps two rows.
            .ThenBy(d => d.Id)
            .Select(d => new ReadDeck(
                d.Id,
                d.Slug,
                d.Title,
                d.Subtitle,
                d.Sharing,
                d.UpdatedAt,
                d.ParentId,
                d.OwnerId,
                db.Slides.Count(s => s.DeckId == d.Id && s.DeletedAt == null),
                db.DeckViewers.Count(v => v.DeckId == d.Id),
                listedTeams.Count(g => g.DeckId == d.Id),
                entries.Where(e => e.DeckId == d.Id).OrderByDescending(e => e.At).ThenByDescending(e => e.Id).FirstOrDefault()))
            .ToListAsync();
    }

    // The level and counts a caller is shown (C3): the deck's whole reach for its owner and for someone who has the parent
    // that reach was made from (a move between the two reads would otherwise show them another parent's numbers); for anyone else the deck's own, so that a parent they don't have changes nothing, except that a deck anyone
    // with the link can open says so.
    private static SharingSummary Shown(bool seesReach, DeckReach reach, SharingSummary own)
    {
        if (seesReach)
        {
            return reach.ToSummary();
        }
        return reach.Level == DeckSharing.Link ? own with { Level = DeckSharing.Link } : own;
    }

    // The live decks inside, newest change first, other people's among them (C8).
    private async Task<IReadOnlyList<DeckInsideRow>> DecksInsideAsync(string deckId)
    {
        var presenterId = PresenterId();
        return await db.Decks.AsNoTracking()
            .Where(d => d.ParentId == deckId)
            .OrderByDescending(d => d.UpdatedAt)
            // Ties keep one order, so a move the caller can't see never swaps two rows.
            .ThenBy(d => d.Id)
            .Select(d => new DeckInsideRow(d.Id, d.Title, d.OwnerId == presenterId))
            .ToListAsync();
    }

    // What a library row is made from.
    private sealed record ReadDeck(
        string Id,
        string Slug,
        string Title,
        string? Subtitle,
        DeckSharing Sharing,
        DateTimeOffset UpdatedAt,
        string? ParentId,
        Guid OwnerId,
        int SlideCount,
        int ViewerCount,
        int TeamCount,
        ActivityEntryRow? LastChange);
}
