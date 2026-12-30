using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests;

[TestFixture]
public class DatabaseTests : ApiTestFixture
{
    // These tests are about the app migrating a new file at startup.
    protected override bool StartsOnMigratedDatabase => false;

    private static readonly string[] SW1_TABLES =
    [
        "Users", "Decks", "Slides", "ActivityEntries", "DeckViewers", "DeckImages",
        "OAuthClients", "OAuthRequests", "OAuthCodes", "AgentTokens", "AudienceSessions", "AudienceJoins",
    ];

    [Test]
    public async Task Startup_WhenAppBoots_AppliesMigrationsToTheConfiguredSqliteFile()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        (await db.Database.GetAppliedMigrationsAsync()).ShouldNotBeEmpty();
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
    }

    // Postgres has its own migration set (Migrations/Postgres); a new migration for both contexts goes at the end of both lists.
    private static readonly string[] KNOWN_POSTGRES_MIGRATIONS = ["_PostgresInitial", "_Sw1261OpenRouterModels", "_CaptionDebug", "_AddPlaybooks", "_AddPages", "_Sw944QuestionLanguages", "_Sw1462TranslationLog", "_AddDeckDeletion", "_Sw1600PageFiles", "_Sw1614TeamDirectory", "_Sw1720ServerPreviews", "_Sw1751QuestionAnswers", "_Sw1781GuessAnswer", "_Sw1830TopBarOn", "_Sw1866RoundClock", "_Sw1922DeckGroups", "_Sw1882Quiz", "_Sw614SlideTimer", "_AddFeedbackComments", "_Sw619QuickPolls"];

    // A new migration is added to the end of KNOWN_MIGRATIONS, the one list to update.
    private static readonly string[] KNOWN_MIGRATIONS =
    [
        "_Initial", "_Sw1Foundation", "_Sw54SignUpApproval", "_Sw2Look", "_Sw4TalkLength", "_Sw5AudienceJoin", "_Sw6Polls", "_Sw9PollKinds",
        "_Sw9Qa", "_Sw50Templates", "_Sw556PaletteTokens", "_Sw568OpenAnswers", "_Sw8OpenResponses", "_Sw8OpenResponseSlideKey",
        "_ProfileAndSharing", "_Sw672OpenEntryFirstSent", "_ActivityActorUserId", "_SlideTranslations", "_DeviceSessions", "_TranslationEngine", "_LiveSpeech",
        "_OptionalGoogleSubject", "_LineCleanup", "_Sw1261OpenRouterModels", "_CaptionDebug", "_AddPlaybooks", "_AddPages", "_Sw944QuestionLanguages", "_Sw1462TranslationLog", "_AddDeckDeletion", "_Sw1600PageFiles", "_Sw1614TeamDirectory",
        "_Sw1751QuestionAnswers", "_Sw1781GuessAnswer", "_Sw1830TopBarOn", "_Sw1866RoundClock", "_Sw1922DeckGroups", "_Sw1882Quiz", "_Sw614SlideTimer",
        "_AddFeedbackComments", "_Sw619QuickPolls",
    ];

    [Test]
    public async Task Startup_WhenFreshDatabase_ShouldApplyEveryMigration()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();
        var known = TestDb.IsPostgres ? KNOWN_POSTGRES_MIGRATIONS : KNOWN_MIGRATIONS;

        var message = "Applied migrations differ from KNOWN_MIGRATIONS (KNOWN_POSTGRES_MIGRATIONS on Postgres) in DatabaseTests.cs: add the new migration's name suffix to the end of that list. "
            + $"Applied: [{string.Join(", ", applied)}].";
        applied.Count.ShouldBe(known.Length, message);
        for (var i = 0; i < known.Length; i++)
        {
            applied[i].EndsWith(known[i], StringComparison.Ordinal).ShouldBeTrue(message);
        }
    }

    [Test]
    [SqliteOnly("reads sqlite_master")]
    public async Task Startup_WhenFreshDatabase_ShouldCreateEverySw1Table()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var tables = await db.Database
            .SqlQueryRaw<string>("SELECT name AS Value FROM sqlite_master WHERE type = 'table'")
            .ToListAsync();

        foreach (var table in SW1_TABLES)
        {
            tables.ShouldContain(table);
        }
        tables.ShouldNotContain("Notes");
    }
}
