namespace SlideWorks.WebApi.Tests.Support.Storage;

// Asserts which constraint the database refused a write with. The message is the provider's own, so each test gives the
// SQLite text and the Postgres text; the test fails on the tier that runs it when that text is missing.
public static class DbRefusal
{
    public static void ShouldBeRefusedBy(this Exception? refusal, string sqlite, string postgres)
        => refusal!.Message.ShouldContain(TestDb.IsPostgres ? postgres : sqlite);

    public static string Unique(string index) => $"violates unique constraint \"{index}\"";

    public static string Check(string constraint) => $"violates check constraint \"{constraint}\"";
}
