using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Marks a test or fixture that needs Postgres (SLIDEWORKS_TEST_DB=postgres), such as one with server previews on. Ignored
// otherwise.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class NeedsPostgresAttribute : NUnitAttribute, IApplyToTest
{
    public void ApplyToTest(Test test)
    {
        if (!TestDb.IsPostgres && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, "Needs Postgres: set SLIDEWORKS_TEST_DB=postgres.");
        }
    }
}
