using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Previews;

// SLIDEWORKS_SERVER_PREVIEWS: whether this server draws previews and pictures for agents. Off unless it says true.
// StartupChecks refuses a value that is neither true nor false.
[RegisterSingleton]
public sealed class ServerPreviews(IConfiguration configuration)
{
    public const string SETTING = "SLIDEWORKS_SERVER_PREVIEWS";

    public bool On { get; } = bool.TryParse(configuration[SETTING], out var on) && on;
}
