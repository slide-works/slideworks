using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Usage.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Usage.Admin;

// Reads and saves the admin's switch. This pod follows a change before the answer goes out, the others through the signal.
[RegisterPerRequest]
public class AdminUsage(
    AppDbContext db,
    UsageSettings settings,
    UsageSwitchReader reader,
    IPodSignals signals,
    TimeProvider time,
    ICurrentActor actor,
    ILogger<AdminUsage> logger)
{
    private const string KEY = "PK_UsageSettings";

    public async Task<AdminUsageView> GetAsync(CancellationToken cancellationToken)
    {
        var chosen = await db.UsageSettings.AsNoTracking().Select(row => (bool?)row.On).SingleOrDefaultAsync(cancellationToken);
        return new AdminUsageView(chosen ?? true, settings.LockedOff, settings.Collector);
    }

    public async Task<AdminUsageView> SetAsync(SetUsageRequest request, CancellationToken cancellationToken)
    {
        if (await ChangeAsync(request.On, cancellationToken) == 0)
        {
            db.UsageSettings.Add(new UsageSettingsRow { On = request.On, ChangedAt = time.GetUtcNow(), ChangedByUserId = actor.PresenterId });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException error) when (db.IsUniqueViolation(error, KEY))
            {
                // Another admin gave the first answer in between: change that row.
                await ChangeAsync(request.On, cancellationToken);
            }
        }
        logger.LogInformation("Feature counts turned {On} by {UserId}", request.On ? "on" : "off", actor.PresenterId);
        await reader.ReadAsync(cancellationToken);
        await TellOtherPodsAsync();
        return await GetAsync(cancellationToken);
    }

    private Task<int> ChangeAsync(bool on, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        var by = actor.PresenterId;
        return db.UsageSettings.ExecuteUpdateAsync(
            set => set.SetProperty(row => row.On, on).SetProperty(row => row.ChangedAt, now).SetProperty(row => row.ChangedByUserId, by),
            cancellationToken);
    }

    private async Task TellOtherPodsAsync()
    {
        try
        {
            await signals.PublishAsync(UsageChanged.Instance);
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Other instances were not told about the feature counts switch; they read it within a minute");
        }
    }
}
