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

        var refusedUnknownDefault = await PutDefaultAsync("no-such-model");
        refusedUnknownDefault.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedUnknownDefault)).ShouldBe("That model isn't in the server config.");
        var refusedNullDefault = await PutDefaultAsync(null);
        refusedNullDefault.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedNullDefault)).ShouldBe("That model isn't in the server config.");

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

        var refusedDuplicate = await PostPairAsync("fr", "en", TranslationTestModels.GEMMA);

        var english = LanguageCatalogue.Find("en")!.EnglishName;
        var french = LanguageCatalogue.Find("fr")!.EnglishName;
        refusedDuplicate.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorAsync(refusedDuplicate)).ShouldBe($"{english} ↔ {french} already has a row. Change its model in the table.");
        (await RowsAsync("en", "fr")).ShouldHaveSingleItem().ModelId.ShouldBe(TranslationTestModels.HY);
    }

    [Test]
    public async Task PostPair_WhenModelLacksLanguage_ShouldReturn400()
    {
        var refusedUncoveredLanguage = await PostPairAsync("th", "zh-Hans", TranslationTestModels.HY);
        refusedUncoveredLanguage.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedUncoveredLanguage)).ShouldBe("That model doesn't cover both languages.");
        var refusedUnknownPairModel = await PostPairAsync("th", "ko", "no-such-model");
        refusedUnknownPairModel.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedUnknownPairModel)).ShouldBe("That model isn't in the server config.");

        (await RowsAsync("th", "zh-Hans")).ShouldBeEmpty();
        (await RowsAsync("ko", "th")).ShouldBeEmpty();
    }

    [Test]
    public async Task PostPair_WhenSameLanguage_ShouldReturn400()
    {
        var refusedSameLanguage = await PostPairAsync("es", "es", TranslationTestModels.HY);
        refusedSameLanguage.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedSameLanguage)).ShouldBe("Pick two different languages.");

        (await RowsAsync("es", "es")).ShouldBeEmpty();
    }

    [Test]
    public async Task PostPair_WhenUnknownLanguage_ShouldReturn400NamingTheCode()
    {
        var refusedUnknownCode = await PostPairAsync("en", "xx", TranslationTestModels.HY);
        refusedUnknownCode.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedUnknownCode)).ShouldBe("xx isn't a supported language.");
        var refusedEmptyCode = await PostPairAsync("", "en", TranslationTestModels.HY);
        refusedEmptyCode.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedEmptyCode)).ShouldBe(" isn't a supported language.");
    }

    [Test]
    public async Task PutPair_WhenNoRow_ShouldReturn404()
    {
        var refusedMissingRow = await PutPairAsync("ja", "pt", TranslationTestModels.HY);
        refusedMissingRow.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(refusedMissingRow)).ShouldBe("That pair has no row.");

        (await RowsAsync("ja", "pt")).ShouldBeEmpty();
    }

    [Test]
    public async Task PutPair_WhenModelNotConfigured_ShouldReturn400AndKeepTheRow()
    {
        (await PostPairAsync("ja", "ko", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var refusedUnknownModelOnPut = await PutPairAsync("ko", "ja", "no-such-model");
        refusedUnknownModelOnPut.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorAsync(refusedUnknownModelOnPut)).ShouldBe("That model isn't in the server config.");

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
        var refusedSecondDelete = await DeletePairAsync("ko", "pt");
        refusedSecondDelete.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorAsync(refusedSecondDelete)).ShouldBe("That pair has no row.");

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
        (await ErrorAsync(responses[0])).ShouldBe("Admins only");
        (await CurrentAsync()).DefaultModelId.ShouldBe(before.DefaultModelId);
        (await RowsAsync("fr", "pt")).ShouldBeEmpty();
    }
}
