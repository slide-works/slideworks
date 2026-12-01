using NUnit.Framework.Interfaces;
using NUnit.Framework.Internal;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Marks a test or fixture that only means something on SQLite (it reads sqlite_master, opens the database file, or pins
// SQLite's own behaviour). Ignored, with the reason, when SLIDEWORKS_TEST_DB=postgres.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class SqliteOnlyAttribute(string reason) : NUnitAttribute, IApplyToTest
{
    public void ApplyToTest(Test test)
    {
        if (TestDb.IsPostgres && test.RunState != RunState.NotRunnable)
        {
            test.RunState = RunState.Ignored;
            test.Properties.Set(PropertyNames.SkipReason, $"SQLite only: {reason}");
        }
    }
}
