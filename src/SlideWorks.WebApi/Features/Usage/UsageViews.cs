using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Settings;

namespace SlideWorks.WebApi.Features.Usage;

// The usage part of GET /api/me.
[RegisterPerRequest]
public class UsageViews(ServerSettings server, UsageSettings settings)
{
    // Null while the counts are off, so the web app sends nothing.
    public UsageView? For(Guid userId) => settings.Enabled ? new UsageView(userId.ToString(), settings.Collector) : null;

    // Whether an admin still has to be told that the counts are on: until one of them answers, here or on /admin/usage.
    public async Task<bool> NoticeAsync(CancellationToken cancellationToken = default) =>
        settings.Enabled && await server.FindAsync<UsageCounts>(ServerSettingKeys.USAGE_COUNTS, cancellationToken) == null;
}
