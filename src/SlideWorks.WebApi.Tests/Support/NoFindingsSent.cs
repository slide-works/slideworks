using System.Runtime.CompilerServices;

namespace SlideWorks.WebApi.Tests.Support;

// SlideWorks sends its feature counts from every environment, tests included, so every host a test starts is given a
// collector on this machine that nothing listens on. An environment variable, so that no host can be forgotten. A test
// about Findings names its own collector in its configuration, which wins.
public static class NoFindingsSent
{
    public const string COLLECTOR = "http://127.0.0.1:9/v1/findings";

#pragma warning disable CA2255 // A test assembly is the application here: this has to run before any fixture does.
    [ModuleInitializer]
#pragma warning restore CA2255
    public static void Set() => Environment.SetEnvironmentVariable("Findings__Collector", COLLECTOR);
}
