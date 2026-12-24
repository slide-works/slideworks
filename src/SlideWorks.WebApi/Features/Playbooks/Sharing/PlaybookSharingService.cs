using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// Who a playbook is shared with: GET and PUT /api/playbooks/{id}/sharing, the owner's alone (C8, D10). A change is not an
// edit: the revision and the last-edit line stay as they were. The list and EveryoneCanEdit are kept at every level; what
// they open at each level is PlaybookAccess's rule.
[RegisterPerRequest]
public class PlaybookSharingService(
    AppDbContext db,
    ICurrentActor actor,
    IPlaybookAccess access,
    IPublicUrls urls,
    TimeProvider clock,
    IAvatars avatars,
    IShareGuard guard,
    IShareRecipients recipients,
    IShareNotifier notifier,
    IShareList shareList,
    IDirectoryStatus directoryStatus)
{
    public async Task<ItemSharingView> GetAsync(string id) => await ViewAsync(await RequireOwnedAsync(id));

    // Applied whole or refused with nothing written: every refusal comes before the commit, pages made public included.
    public async Task<ItemSharingResult> UpdateAsync(string id, ItemSharingUpdate update)
    {
        IReadOnlyList<string> added;
        PlaybookRecord record;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.LockAsync($"playbook:{id}");
            record = await RequireOwnedAsync(id);
            var people = await db.PlaybookPersonGrants.Where(g => g.PlaybookId == id).ToListAsync();
            var teams = await db.PlaybookGroupGrants.Where(g => g.PlaybookId == id).ToListAsync();
            var check = await shareList.CheckAsync(update.People, update.Teams, actor.Email, LivePeople(people), LiveTeams(teams));
            added = check.AddedEmails;
            var privatePages = update.Level == Visibility.Public ? await PlaybookPrivatePages.OfAsync(db, record) : [];
            if (privatePages.Count > 0 && !update.MakePagesPublic)
            {
                throw PlaybookPrivatePages.Refusal(privatePages);
            }
            if (added.Count > 0)
            {
                await guard.AdmitAsync(record.OwnerId, added);
            }
            if (privatePages.Count > 0)
            {
                await PagePublishing.MakePublicAsync(db, record.OwnerId, [.. privatePages.Select(p => p.Id)], clock.GetUtcNow());
            }
            record.Visibility = update.Level;
            if (update.Everyone is { } everyone)
            {
                record.EveryoneCanEdit = everyone == DeckViewerAccess.Write;
            }
            WritePeople(id, people, check.People);
            WriteTeams(id, teams, check.Teams);
            await db.SaveChangesAsync();
            await recipients.RecordAsync(record.OwnerId, id, added);
            await transaction.CommitAsync();
        }
        if (added.Count > 0)
        {
            await notifier.QueueAsync(new ShareNotice(ShareKind.Playbook, id, record.OwnerId, added));
        }
        return new ItemSharingResult(Applied: true, OthersLosing: 0, PlaybooksMadePrivate: [], await ViewAsync(record));
    }

    // Someone who can see it but doesn't own it gets not_owner; anyone else, and a deleted playbook, 404.
    private async Task<PlaybookRecord> RequireOwnedAsync(string id)
    {
        var seen = await access.FindVisibleAsync(actor, id) ?? throw new NotFoundException($"No playbook {id}.");
        if (!access.IsOwner(actor, seen))
        {
            throw PlaybookRefusedException.NotOwner();
        }
        return await db.Playbooks.SingleOrDefaultAsync(p => p.Id == id && p.DeletedAt == null) ?? throw new NotFoundException($"No playbook {id}.");
    }

    private async Task<ItemSharingView> ViewAsync(PlaybookRecord record)
    {
        var people = await db.PlaybookPersonGrants.AsNoTracking().Where(g => g.PlaybookId == record.Id).ToListAsync();
        var teams = await db.PlaybookGroupGrants.AsNoTracking().Where(g => g.PlaybookId == record.Id).ToListAsync();
        var list = await shareList.RowsAsync(LivePeople(people), LiveTeams(teams));
        var owner = await db.Users.AsNoTracking().SingleAsync(u => u.Id == record.OwnerId);
        var privatePages = await PlaybookPrivatePages.OfAsync(db, record);
        return new ItemSharingView(
            record.Visibility,
            record.EveryoneCanEdit ? "write" : "read",
            list.People,
            list.Teams,
            await directoryStatus.ViewAsync(),
            new SharingOwnerView(owner.Email, owner.Name, avatars.For(owner)),
            $"{urls.Base}/playbooks/{record.Id}",
            new Uri(urls.Base).Host,
            [.. privatePages.Select(p => p.Name)]);
    }

    private static List<SharePerson> LivePeople(IEnumerable<PlaybookPersonGrant> grants)
        => grants.Where(g => g.RemovedAt == null).Select(g => new SharePerson(g.Email, g.Access)).ToList();

    private static List<ShareTeam> LiveTeams(IEnumerable<PlaybookGroupGrant> grants)
        => grants.Where(g => g.RemovedAt == null).Select(g => new ShareTeam(g.GroupId, g.Access, g.MembersWhenShared)).ToList();

    // Someone taken off keeps their row with RemovedAt set; one who comes back starts again with what they are given now.
    private void WritePeople(string playbookId, IReadOnlyList<PlaybookPersonGrant> grants, IReadOnlyList<SharePerson> next)
    {
        var now = clock.GetUtcNow();
        var wanted = next.ToDictionary(p => p.Email, StringComparer.Ordinal);
        foreach (var grant in grants)
        {
            if (!wanted.TryGetValue(grant.Email, out var person))
            {
                grant.RemovedAt ??= now;
                continue;
            }
            if (grant.RemovedAt != null)
            {
                grant.RemovedAt = null;
                grant.AddedAt = now;
            }
            grant.Access = person.Access;
        }
        var had = grants.Select(g => g.Email).ToHashSet(StringComparer.Ordinal);
        db.PlaybookPersonGrants.AddRange(next.Where(p => !had.Contains(p.Email))
            .Select(p => new PlaybookPersonGrant { PlaybookId = playbookId, Email = p.Email, Access = p.Access, AddedAt = now }));
    }

    private void WriteTeams(string playbookId, IReadOnlyList<PlaybookGroupGrant> grants, IReadOnlyList<ShareTeam> next)
    {
        var now = clock.GetUtcNow();
        var wanted = next.ToDictionary(t => t.Id, StringComparer.Ordinal);
        foreach (var grant in grants)
        {
            if (!wanted.TryGetValue(grant.GroupId, out var team))
            {
                grant.RemovedAt ??= now;
                continue;
            }
            if (grant.RemovedAt != null)
            {
                grant.RemovedAt = null;
                grant.AddedAt = now;
            }
            grant.Access = team.Access;
            grant.MembersWhenShared = team.MembersWhenShared;
        }
        var had = grants.Select(g => g.GroupId).ToHashSet(StringComparer.Ordinal);
        db.PlaybookGroupGrants.AddRange(next.Where(t => !had.Contains(t.Id)).Select(t => new PlaybookGroupGrant
        {
            PlaybookId = playbookId,
            GroupId = t.Id,
            Access = t.Access,
            MembersWhenShared = t.MembersWhenShared,
            AddedAt = now,
        }));
    }
}
