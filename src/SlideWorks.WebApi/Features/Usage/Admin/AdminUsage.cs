using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Settings;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Usage.Admin;

// Reads and saves the admin's switch. This pod follows a change before the answer goes out, the others through the signal.
[RegisterPerRequest]
public class AdminUsage(
    ServerSettings server,
    UsageSettings settings,
    UsageSwitchReader reader,
    IPodSignals signals,
    ICurrentActor actor,
    ILogger<AdminUsage> logger)
{
    public async Task<AdminUsageView> GetAsync(CancellationToken cancellationToken)
    {
        var chosen = await server.FindAsync<UsageCounts>(ServerSettingKeys.USAGE_COUNTS, cancellationToken);
        return new AdminUsageView((chosen ?? UsageCounts.On) == UsageCounts.On, settings.LockedOff, settings.Collector);
    }

    public async Task<AdminUsageView> SetAsync(SetUsageRequest request, CancellationToken cancellationToken)
    {
        await server.SetAsync(ServerSettingKeys.USAGE_COUNTS, request.On ? UsageCounts.On : UsageCounts.Off, cancellationToken);
        logger.LogInformation("Feature counts turned {On} by {UserId}", request.On ? "on" : "off", actor.PresenterId);
        await reader.ReadAsync(cancellationToken);
        await TellOtherPodsAsync();
        return await GetAsync(cancellationToken);
    }

    // The notice may be on a page that was open while another admin turned the counts off: that answer stands.
    public async Task<AdminUsageView> AcknowledgeAsync(CancellationToken cancellationToken)
    {
        await server.SetIfUnsetAsync(ServerSettingKeys.USAGE_COUNTS, UsageCounts.On, cancellationToken);
        return await GetAsync(cancellationToken);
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
