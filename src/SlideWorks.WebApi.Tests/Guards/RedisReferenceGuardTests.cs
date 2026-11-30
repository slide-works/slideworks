using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Tests.Guards;

// StackExchange.Redis is reached only through the live-state primitives (C5): outside the Redis implementations, the shared
// connection and the backplane's setup, production code names no Redis type, so a live area cannot grow its own Redis calls.
[TestFixture]
public partial class RedisReferenceGuardTests
{
    private static readonly string[] ALLOWED = ["Infrastructure/Setup/RedisConnection.cs", "Realtime/LiveState/Redis*.cs"];

    [GeneratedRegex(@"\bStackExchange\.Redis\b")]
    private static partial Regex Reference();

    [Test]
    public void StackExchangeRedis_WhenReferencedOutsideTheAllowedFiles_ShouldFail()
    {
        var allowed = ProductionSource.Matching(ALLOWED);
        var offenders = ProductionSource.Files(string.Empty)
            .Where(file => !allowed.Contains(file))
            .Where(file => File.ReadLines(file).Where(line => !line.TrimStart().StartsWith("//", StringComparison.Ordinal)).Any(line => Reference().IsMatch(line)))
            .Select(file => Path.GetRelativePath(ProductionSource.WebApiDirectory(), file))
            .ToList();

        allowed.ShouldContain(file => file.EndsWith("RedisLiveStore.cs", StringComparison.Ordinal), "the allow list must match the Redis implementations");
        offenders.ShouldBeEmpty("reach Redis through ILiveStore, ILiveLocks, ILiveSeq, ILivePods or IPodSignals");
    }
}
