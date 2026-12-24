using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Data;

namespace SlideWorks.WebApi.Features.TeamDirectory;

[RegisterPerRequest(For = typeof(IDirectoryStatus))]
public sealed class DirectoryStatus(AppDbContext db, DirectorySettings settings, IDisplayDates dates) : IDirectoryStatus
{
    public async Task<DirectoryView?> ViewAsync()
    {
        if (!settings.On)
        {
            return null;
        }
        var finished = db.DirectorySyncRuns.AsNoTracking()
            .Where(r => r.Result != DirectorySyncResult.Running)
            .OrderByDescending(r => r.FinishedAt);
        var newest = await finished.Select(r => (DirectorySyncResult?)r.Result).FirstOrDefaultAsync();
        var synced = await finished.Where(r => r.Result == DirectorySyncResult.Synced).Select(r => r.FinishedAt).FirstOrDefaultAsync();
        return new DirectoryView(
            settings.Name,
            synced is { } at ? dates.Ago(at) : null,
            newest is { } result && result != DirectorySyncResult.Synced);
    }
}
