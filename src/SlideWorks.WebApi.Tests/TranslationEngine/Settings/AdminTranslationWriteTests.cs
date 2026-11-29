using System.Net;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// The admin writes of SW-943 K9: PUT default, POST pairs, PUT pairs/{a}/{b} and DELETE pairs/{a}/{b}. What is stored is
// read through IEngineSettings and the rows, not from the response view. The fixture shares one database, so each test
// uses its own pair.
[TestFixture]
public class AdminTranslationWriteTests : TranslationSettingsFixture
{
    [Test]
    public async Task PutDefault_WhenModelNotConfigured_ShouldReturn400AndChangeNothing()
    {
        var before = await CurrentAsync();

        var refused1 = await PutDefaultAsync("no-such-model");
        refused1.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused1)).ShouldBe("That model isn't in the server config.");
        var refused2 = await PutDefaultAsync(null);
        refused2.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused2)).ShouldBe("That model isn't in the server config.");

        (await CurrentAsync()).DefaultModelId.ShouldBe(before.DefaultModelId);
    }

    [Test]
    public async Task PutDefault_WhenConfiguredModel_ShouldStoreItForTheNextRead()
    {
        (await PutDefaultAsync(TranslationTestModels.GEMMA)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await CurrentAsync()).DefaultModelId.ShouldBe(TranslationTestModels.GEMMA);
    }

    [Test]
    public async Task PostPair_WhenReversedOrder_ShouldStoreSorted()
    {
        (await PostPairAsync("th", "de", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var row = (await RowsAsync("de", "th")).ShouldHaveSingleItem();
        row.ModelId.ShouldBe(TranslationTestModels.HY);
        (await CurrentAsync()).Overrides.ShouldContain(o => o.A == "de" && o.B == "th");
    }

    [Test]
    public async Task PostPair_WhenDuplicate_ShouldReturn409NamingPair()
    {
        (await PostPairAsync("en", "fr", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await PostPairAsync("fr", "en", TranslationTestModels.GEMMA);

        var english = LanguageCatalogue.Find("en")!.EnglishName;
        var french = LanguageCatalogue.Find("fr")!.EnglishName;
        var refused3 = response;
        refused3.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorAsync(refused3)).ShouldBe($"{english} ↔ {french} already has a row. Change its model in the table.");
        (await RowsAsync("en", "fr")).ShouldHaveSingleItem().ModelId.ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task PostPair_WhenModelLacksLanguage_ShouldReturn400()
    {
        var refused4 = await PostPairAsync("th", "zh-Hans", TranslationTestModels.HY);
        refused4.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused4)).ShouldBe("That model doesn't cover both languages.");
        var refused5 = await PostPairAsync("th", "ko", "no-such-model");
        refused5.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused5)).ShouldBe("That model isn't in the server config.");

        (await RowsAsync("th", "zh-Hans")).ShouldBeEmpty();
        (await RowsAsync("ko", "th")).ShouldBeEmpty();
    }

    [Test]
    public async Task PostPair_WhenSameLanguage_ShouldReturn400()
    {
        var refused6 = await PostPairAsync("es", "es", TranslationTestModels.HY);
        refused6.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused6)).ShouldBe("Pick two different languages.");

        (await RowsAsync("es", "es")).ShouldBeEmpty();
    }

    [Test]
    public async Task PostPair_WhenUnknownLanguage_ShouldReturn400NamingTheCode()
    {
        var refused7 = await PostPairAsync("en", "xx", TranslationTestModels.HY);
        refused7.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused7)).ShouldBe("xx isn't a supported language.");
        var refused8 = await PostPairAsync("", "en", TranslationTestModels.HY);
        refused8.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused8)).ShouldBe(" isn't a supported language.");
    }

    [Test]
    public async Task PutPair_WhenNoRow_ShouldReturn404()
    {
        var refused9 = await PutPairAsync("ja", "pt", TranslationTestModels.HY);
        refused9.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(refused9)).ShouldBe("That pair has no row.");

        (await RowsAsync("ja", "pt")).ShouldBeEmpty();
    }

    [Test]
    public async Task PutPair_WhenModelNotConfigured_ShouldReturn400AndKeepTheRow()
    {
        (await PostPairAsync("ja", "ko", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var refused10 = await PutPairAsync("ko", "ja", "no-such-model");
        refused10.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refused10)).ShouldBe("That model isn't in the server config.");

        (await RowsAsync("ja", "ko")).ShouldHaveSingleItem().ModelId.ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task PutPair_WhenReversedOrder_ShouldChangeTheSortedRow()
    {
        (await PostPairAsync("de", "ja", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await PutPairAsync("ja", "de", TranslationTestModels.GEMMA)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await RowsAsync("de", "ja")).ShouldHaveSingleItem().ModelId.ShouldBe(TranslationTestModels.GEMMA);
    }

    [Test]
    public async Task DeletePair_WhenLive_ShouldSoftDeleteAndAllowReAdd()
    {
        (await PostPairAsync("ko", "pt", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await DeletePairAsync("pt", "ko")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var removed = (await RowsAsync("ko", "pt")).ShouldHaveSingleItem();
        removed.RemovedAt.ShouldBe(Clock.GetUtcNow());
        (await CurrentAsync()).Overrides.ShouldNotContain(o => o.A == "ko" && o.B == "pt");
        var refused11 = await DeletePairAsync("ko", "pt");
        refused11.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(refused11)).ShouldBe("That pair has no row.");

        (await PostPairAsync("ko", "pt", TranslationTestModels.GEMMA)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var rows = await RowsAsync("ko", "pt");
        rows.Count.ShouldBe(2);
        rows.Single(row => row.RemovedAt == null).ModelId.ShouldBe(TranslationTestModels.GEMMA);
    }

    [Test]
    public async Task Writes_WhenNotAdmin_ShouldReturn403()
    {
        using var sam = ClientFor(TestUser.Sam);
        var before = await CurrentAsync();

        var responses = new[]
        {
            await PutDefaultAsync(TranslationTestModels.GEMMA, sam),
            await PostPairAsync("fr", "pt", TranslationTestModels.HY, sam),
            await PutPairAsync("fr", "pt", TranslationTestModels.HY, sam),
            await DeletePairAsync("fr", "pt", sam),
        };

        responses.ShouldAllBe(response => response.StatusCode == HttpStatusCode.Forbidden);
        (await CurrentAsync()).DefaultModelId.ShouldBe(before.DefaultModelId);
        (await RowsAsync("fr", "pt")).ShouldBeEmpty();
    }
}
