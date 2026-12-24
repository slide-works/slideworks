using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.TeamDirectory.Admin;

// Builds the admin's team directory screen.
[RegisterPerRequest]
public class AdminDirectoryViews(AppDbContext db, DirectorySettings settings, IGroupMembership membership, IDisplayDates dates, TimeProvider clock)
{
    private const int RUNS_SHOWN = 10;

    private const string NO_CHANGES = "No changes";

    public async Task<AdminDirectoryView> BuildAsync()
    {
        if (!settings.On)
        {
            return new AdminDirectoryView("off", null, 0, 0, null, null, null, []);
        }
        // Read first: a run that finishes between these reads then shows as running, never as missing.
        var running = await db.DirectorySyncRuns.AnyAsync(r => r.Result == DirectorySyncResult.Running);
        var finished = db.DirectorySyncRuns.AsNoTracking()
            .Where(r => r.Result != DirectorySyncResult.Running)
            .OrderByDescending(r => r.FinishedAt);
        var runs = await finished.Take(RUNS_SHOWN).ToListAsync();
        var synced = await finished.Where(r => r.Result == DirectorySyncResult.Synced).Select(r => r.FinishedAt).FirstOrDefaultAsync();
        var newest = runs.FirstOrDefault();
        return new AdminDirectoryView(
            State(running, newest),
            settings.Name,
            await db.DirectoryGroups.CountAsync(g => g.DeletedAt == null),
            await membership.Members.Select(m => m.Email).Distinct().CountAsync(),
            synced is { } at ? dates.Ago(at) : null,
            NextSync(),
            newest is { Result: not DirectorySyncResult.Synced } ? newest.Message : null,
            [.. runs.Select(Row)]);
    }

    private static string State(bool running, DirectorySyncRun? newest)
    {
        if (running)
        {
            return "running";
        }
        return newest?.Result switch
        {
            null => "waiting",
            DirectorySyncResult.Synced => "ok",
            _ => "failed",
        };
    }

    private AdminDirectoryRun Row(DirectorySyncRun run) => new(
        dates.Ago(run.FinishedAt!.Value),
        run.Result.ToString().ToLowerInvariant(),
        Changes((run.GroupsAdded, "added"), (run.GroupsRenamed, "renamed"), (run.GroupsDeleted, "deleted")),
        Changes((run.MembersAdded, "added"), (run.MembersRemoved, "removed")),
        run.Message);

    private static string Changes(params (int Count, string What)[] changes)
    {
        var made = changes.Where(c => c.Count > 0).Select(c => $"{c.Count.ToString(CultureInfo.InvariantCulture)} {c.What}").ToList();
        return made.Count > 0 ? string.Join(", ", made) : NO_CHANGES;
    }

    // Such as "today at 18:00 UTC"; null when SlideWorks has no command to run.
    private string? NextSync()
    {
        if (settings.SyncCommand is null)
        {
            return null;
        }
        var now = clock.GetUtcNow();
        var next = SyncDue.Next(now, settings.Schedule);
        var day = next.UtcDateTime.Date == now.UtcDateTime.Date ? "today" : "tomorrow";
        return $"{day} at {next.UtcDateTime.ToString("HH:mm", CultureInfo.InvariantCulture)} UTC";
    }
}
