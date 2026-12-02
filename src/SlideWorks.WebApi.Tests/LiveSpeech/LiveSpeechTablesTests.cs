using SlideWorks.WebApi.Tests.Support.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

[TestFixture]
public class LiveSpeechTablesTests : ApiTestFixture
{
    [Test]
    public async Task Migrate_WhenApplied_ShouldCreateLiveSpeechTables()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var tables = await db.Database.SqlQueryRaw<string>(TestDb.IsPostgres
            ? "SELECT table_name AS \"Value\" FROM information_schema.tables WHERE table_schema = current_schema()"
            : "SELECT name AS Value FROM sqlite_master WHERE type = 'table'").ToListAsync();
        tables.ShouldContain("SpeechModels");
        tables.ShouldContain("CaptionLines");
        tables.ShouldContain("CaptionDeliveries");
        tables.ShouldContain("DevicePairingCodes");

        var pairingColumns = await db.Database.SqlQueryRaw<string>(TestDb.IsPostgres
            ? "SELECT column_name AS \"Value\" FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'DevicePairingCodes'"
            : "SELECT name AS Value FROM pragma_table_info('DevicePairingCodes')").ToListAsync();
        pairingColumns.ShouldNotContain("DeckId");
    }
}
