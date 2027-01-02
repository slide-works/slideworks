using ShipLean.Findings.Mcp;
using SlideWorks.WebApi.Features.Usage;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// The only place the ShipLean.Findings.Mcp package is wired (SW-2307). It counts every MCP tool call, in the background.
public static class UsageSetup
{
    // The admin's switch, as a configuration source after every other one.
    public static WebApplicationBuilder AddSlideWorksUsage(this WebApplicationBuilder builder)
    {
        var admin = new UsageSwitch();
        builder.Services.AddSingleton(admin);
        ((IConfigurationBuilder)builder.Configuration).Add(admin);
        return builder;
    }

    // Added before the server's other call filters, so a call they refuse is counted too, as an error. The person is the
    // user's id, never an email: the same id the web app counts them under (UsageViews).
    public static IMcpServerBuilder CountToolCalls(this IMcpServerBuilder builder) =>
        builder.WithFindings(UsageSettings.APP, personClaim: SlideWorksClaims.PRESENTER_ID);
}
