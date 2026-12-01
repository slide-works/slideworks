namespace SlideWorks.WebApi.Infrastructure.Setup;

// The settings are not an allowed combination, or something they name is unreachable. Thrown before the first write, so
// the process exits non-zero having changed nothing.
public sealed class StartupRefusedException(string message) : Exception(message)
{
}
