using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Marks a test or fixture that needs the Redis tier (SLIDEWORKS_TEST_REDIS=on, with SLIDEWORKS_TEST_DB=postgres). Ignored
// otherwise.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class NeedsRedisAttribute : NUnitAttribute, IApplyToTest
{
    public void ApplyToTest(Test test)
    {
        if (!TestDb.UsesRedis && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, "Needs the Redis tier: set SLIDEWORKS_TEST_DB=postgres and SLIDEWORKS_TEST_REDIS=on.");
        }
    }
}
