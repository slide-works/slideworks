using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// IEngineSettings (SW-943 K5) with no settings row yet: the first read seeds the default from config, once. This
// fixture does nothing else, since the seed happens only on the first read of its database.
[TestFixture]
public class EngineSettingsSeedTests : TranslationSettingsFixture
{
    [Test]
    public async Task CurrentAsync_WhenNoRow_ShouldSeedDefaultFromConfigOnce()
    {
        var first = await Task.WhenAll(CurrentAsync(), CurrentAsync(), CurrentAsync());
        var again = await CurrentAsync();

        first.ShouldAllBe(snapshot => snapshot.DefaultModelId == TranslationTestModels.HY);
        again.DefaultModelId.ShouldBe(TranslationTestModels.HY);
        again.Overrides.ShouldBeEmpty();
        var row = (await SettingsRowsAsync()).ShouldHaveSingleItem();
        row.Id.ShouldBe(1);
        row.DefaultModelId.ShouldBe(TranslationTestModels.HY);
        row.ChangedByUserId.ShouldBeNull();
    }
}

// The stored default wins over a changed config: the seed is never overwritten.
[TestFixture]
public class EngineSettingsStoredDefaultTests : TranslationSettingsFixture
{
    [Test]
    public async Task CurrentAsync_WhenSeededThenConfigChanges_ShouldKeepStoredDefault()
    {
        (await CurrentAsync()).DefaultModelId.ShouldBe(TranslationTestModels.HY);
        using var changed = Factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["Translation:DefaultModel"] = TranslationTestModels.GEMMA })));

        var snapshot = await CurrentAsync(changed);

        snapshot.DefaultModelId.ShouldBe(TranslationTestModels.HY);
    }
}

// An override carries who changed it and when (K5).
[TestFixture]
public class EngineSettingsOverrideTests : TranslationSettingsFixture
{
    [Test]
    public async Task CurrentAsync_WhenOverrideWritten_ShouldCarryChangedAtAndBy()
    {
        var added = Clock.GetUtcNow();
        (await PostPairAsync("th", "en", TranslationTestModels.GEMMA)).StatusCode.ShouldBe(HttpStatusCode.OK);
        Clock.Advance(TimeSpan.FromMinutes(7));
        var changed = Clock.GetUtcNow();
        (await PutPairAsync("en", "th", TranslationTestModels.HY)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var ada = await AdaIdAsync();
        var snapshot = await CurrentAsync();

        var row = snapshot.Overrides.ShouldHaveSingleItem();
        row.A.ShouldBe("en");
        row.B.ShouldBe("th");
        row.ModelId.ShouldBe(TranslationTestModels.HY);
        row.ChangedAt.ShouldBe(changed);
        row.ChangedAt.ShouldBeGreaterThan(added);
        row.ChangedByUserId.ShouldBe(ada);
    }
}
