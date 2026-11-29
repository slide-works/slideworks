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

        var tables = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'table'").ToListAsync();
        tables.ShouldContain("SpeechModels");
        tables.ShouldContain("CaptionLines");
        tables.ShouldContain("CaptionDeliveries");
        tables.ShouldContain("DevicePairingCodes");

        var pairingColumns = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('DevicePairingCodes')").ToListAsync();
        pairingColumns.ShouldNotContain("DeckId");
    }
}
