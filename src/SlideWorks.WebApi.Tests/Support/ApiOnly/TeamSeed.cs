using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory.Data;

namespace SlideWorks.WebApi.Tests.Support;

// Writes teams, members, grants and sync runs straight to the database, for tests only, and sets the levels no route can set
// yet. It is the only place a test writes these rows; tests still read through public routes. Stamps come from the app's
// clock. An email is stored as ViewerEmails.Normalize writes it.
public static class TeamSeed
{
    // A live team with these members. Returns its "grp_" id.
    public static Task<string> GroupAsync(WebApplicationFactory<ApiMarker> factory, string name, params string[] emails)
        => WriteAsync(factory, (db, now) =>
        {
            var id = DirectoryGroup.ID_PREFIX + DeckIds.New();
            db.DirectoryGroups.Add(new DirectoryGroup { Id = id, ExternalId = $"seed-{id}", Name = name, CreatedAt = now, UpdatedAt = now });
            db.DirectoryGroupMembers.AddRange(emails.Select(ViewerEmails.Normalize).Distinct()
                .Select(email => new DirectoryGroupMember { GroupId = id, Email = email, AddedAt = now }));
            return Task.FromResult(id);
        });

    // Adds a member, or brings back a removed one.
    public static Task AddMemberAsync(WebApplicationFactory<ApiMarker> factory, string groupId, string email)
        => WriteAsync(factory, async (db, now) =>
        {
            var stored = ViewerEmails.Normalize(email);
            var row = await db.DirectoryGroupMembers.SingleOrDefaultAsync(m => m.GroupId == groupId && m.Email == stored);
            if (row is null)
            {
                db.DirectoryGroupMembers.Add(new DirectoryGroupMember { GroupId = groupId, Email = stored, AddedAt = now });
                return 0;
            }
            row.RemovedAt = null;
            return 0;
        });

    public static Task RemoveMemberAsync(WebApplicationFactory<ApiMarker> factory, string groupId, string email)
        => WriteAsync(factory, async (db, now) =>
        {
            var stored = ViewerEmails.Normalize(email);
            var row = await db.DirectoryGroupMembers.SingleAsync(m => m.GroupId == groupId && m.Email == stored);
            row.RemovedAt = now;
            return 0;
        });

    public static Task DeleteGroupAsync(WebApplicationFactory<ApiMarker> factory, string groupId)
        => WriteAsync(factory, async (db, now) =>
        {
            (await db.DirectoryGroups.SingleAsync(g => g.Id == groupId)).DeletedAt = now;
            return 0;
        });

    public static Task ReviveGroupAsync(WebApplicationFactory<ApiMarker> factory, string groupId)
        => WriteAsync(factory, async (db, _) =>
        {
            (await db.DirectoryGroups.SingleAsync(g => g.Id == groupId)).DeletedAt = null;
            return 0;
        });

    public static Task DeckGrantAsync(WebApplicationFactory<ApiMarker> factory, string deckId, string groupId, DeckViewerAccess access = DeckViewerAccess.Read)
        => WriteAsync(factory, async (db, now) =>
        {
            db.DeckGroupGrants.Add(new DeckGroupGrant { DeckId = deckId, GroupId = groupId, Access = access, MembersWhenShared = await MembersAsync(db, groupId), AddedAt = now });
            return 0;
        });

    // Takes a team off a deck's list: the row stays, with RemovedAt set.
    public static Task RemoveDeckGrantAsync(WebApplicationFactory<ApiMarker> factory, string deckId, string groupId)
        => WriteAsync(factory, async (db, now) =>
        {
            (await db.DeckGroupGrants.SingleAsync(g => g.DeckId == deckId && g.GroupId == groupId)).RemovedAt = now;
            return 0;
        });

    public static Task PlaybookGrantAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, string groupId, DeckViewerAccess access = DeckViewerAccess.Read)
        => WriteAsync(factory, async (db, now) =>
        {
            db.PlaybookGroupGrants.Add(new PlaybookGroupGrant { PlaybookId = playbookId, GroupId = groupId, Access = access, MembersWhenShared = await MembersAsync(db, groupId), AddedAt = now });
            return 0;
        });

    public static Task PageGrantAsync(WebApplicationFactory<ApiMarker> factory, string pageId, string groupId, DeckViewerAccess access = DeckViewerAccess.Read)
        => WriteAsync(factory, async (db, now) =>
        {
            db.PageGroupGrants.Add(new PageGroupGrant { PageId = pageId, GroupId = groupId, Access = access, MembersWhenShared = await MembersAsync(db, groupId), AddedAt = now });
            return 0;
        });

    public static Task PlaybookPersonAsync(
        WebApplicationFactory<ApiMarker> factory, string playbookId, string email, DeckViewerAccess access = DeckViewerAccess.Read, bool removed = false)
        => WriteAsync(factory, (db, now) =>
        {
            db.PlaybookPersonGrants.Add(new PlaybookPersonGrant { PlaybookId = playbookId, Email = ViewerEmails.Normalize(email), Access = access, AddedAt = now, RemovedAt = removed ? now : null });
            return Task.FromResult(0);
        });

    public static Task PagePersonAsync(
        WebApplicationFactory<ApiMarker> factory, string pageId, string email, DeckViewerAccess access = DeckViewerAccess.Read, bool removed = false)
        => WriteAsync(factory, (db, now) =>
        {
            db.PagePersonGrants.Add(new PagePersonGrant { PageId = pageId, Email = ViewerEmails.Normalize(email), Access = access, AddedAt = now, RemovedAt = removed ? now : null });
            return Task.FromResult(0);
        });

    // Removes a team from a playbook's list, as sharing does: the row stays with RemovedAt set.
    public static Task RemovePlaybookGrantAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, string groupId)
        => WriteAsync(factory, async (db, now) =>
        {
            (await db.PlaybookGroupGrants.SingleAsync(g => g.PlaybookId == playbookId && g.GroupId == groupId)).RemovedAt = now;
            return 0;
        });

    public static Task RemovePlaybookPersonAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, string email)
        => WriteAsync(factory, async (db, now) =>
        {
            var stored = ViewerEmails.Normalize(email);
            (await db.PlaybookPersonGrants.SingleAsync(g => g.PlaybookId == playbookId && g.Email == stored)).RemovedAt = now;
            return 0;
        });

    public static Task RemovePageGrantAsync(WebApplicationFactory<ApiMarker> factory, string pageId, string groupId)
        => WriteAsync(factory, async (db, now) =>
        {
            (await db.PageGroupGrants.SingleAsync(g => g.PageId == pageId && g.GroupId == groupId)).RemovedAt = now;
            return 0;
        });

    public static Task RemovePagePersonAsync(WebApplicationFactory<ApiMarker> factory, string pageId, string email)
        => WriteAsync(factory, async (db, now) =>
        {
            var stored = ViewerEmails.Normalize(email);
            (await db.PagePersonGrants.SingleAsync(g => g.PageId == pageId && g.Email == stored)).RemovedAt = now;
            return 0;
        });

    public static Task PlaybookLevelAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, Visibility level, bool everyoneCanEdit = false)
        => WriteAsync(factory, async (db, _) =>
        {
            var playbook = await db.Playbooks.SingleAsync(p => p.Id == playbookId);
            playbook.Visibility = level;
            playbook.EveryoneCanEdit = everyoneCanEdit;
            return 0;
        });

    public static Task PageLevelAsync(WebApplicationFactory<ApiMarker> factory, string pageId, Visibility level)
        => WriteAsync(factory, async (db, _) =>
        {
            (await db.Pages.SingleAsync(p => p.Id == pageId)).Visibility = level;
            return 0;
        });

    // A sync run that started a minute before finishedAt; a Running one has no FinishedAt and started at finishedAt.
    public static Task SyncRunAsync(WebApplicationFactory<ApiMarker> factory, DirectorySyncResult result, DateTimeOffset finishedAt, string? message = null)
        => WriteAsync(factory, (db, _) =>
        {
            var running = result == DirectorySyncResult.Running;
            db.DirectorySyncRuns.Add(new DirectorySyncRun
            {
                Id = Guid.NewGuid(),
                StartedAt = running ? finishedAt : finishedAt.AddMinutes(-1),
                FinishedAt = running ? null : finishedAt,
                Result = result,
                Message = message,
            });
            return Task.FromResult(0);
        });

    private static Task<int> MembersAsync(AppDbContext db, string groupId)
        => db.DirectoryGroupMembers.CountAsync(m => m.GroupId == groupId && m.RemovedAt == null);

    private static async Task<T> WriteAsync<T>(WebApplicationFactory<ApiMarker> factory, Func<AppDbContext, DateTimeOffset, Task<T>> write)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var result = await write(db, scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow());
        await db.SaveChangesAsync();
        return result;
    }
}
