using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Translation:Models (SW-943 K1, D16, D19): read at startup, and an invalid entry stops the server naming its key.
[TestFixture]
public class TranslationModelCatalogueTests
{
    [Test]
    public void Catalogue_WhenEntryHasUnknownLanguage_ShouldFailStartupNamingKey()
    {
        var config = new Dictionary<string, string?>(TranslationTestModels.Config());
        config["Translation:Models:1:Languages:2"] = "xx";
        var dbPath = TestAppFactory.NewDatabasePath();
        using var factory = TestAppFactory.Create(dbPath, new FakeTimeProvider(TimeProvider.System.GetUtcNow()), config);
        try
        {
            var failure = Should.Throw<Exception>(() => factory.CreateClient());

            Messages(failure).ShouldContain(message => message.Contains("Translation:Models:1:Languages:2", StringComparison.Ordinal) && message.Contains("\"xx\"", StringComparison.Ordinal));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [TestCase("Translation:Models:0:Id", "", "Translation:Models:0:Id")]
    [TestCase("Translation:Models:1:Id", TranslationTestModels.HY, "\"hy-mt2-1.8b\" more than once")]
    [TestCase("Translation:Models:0:Endpoint", "llm-hymt2.test", "Translation:Models:0:Endpoint")]
    [TestCase("Translation:Models:0:Endpoint", "ftp://llm-hymt2.test", "Translation:Models:0:Endpoint")]
    [TestCase("Translation:Models:1:Adapter", "Gemma", "Translation:Models:1:Adapter")]
    [TestCase("Translation:Models:1:Adapter", "1", "Translation:Models:1:Adapter")]
    [TestCase("Translation:Models:0:TimeoutMs", "0", "Translation:Models:0:TimeoutMs")]
    [TestCase("Translation:Models:1:Parallel", "0", "Translation:Models:1:Parallel")]
    [TestCase("Translation:Models:1:Parallel", "", "Translation:Models:1:Parallel")]
    public void Catalogue_WhenEntryIsInvalid_ShouldThrowNamingKey(string key, string value, string named)
    {
        var config = new Dictionary<string, string?>(TranslationTestModels.Config());
        config[key] = value;

        var failure = Should.Throw<InvalidOperationException>(() => new TranslationModelCatalogue(Configuration(config)));

        failure.Message.ShouldContain(named, Case.Sensitive);
    }

    // OpenRouter models live in the database (SW-1261 P9), so config can't declare one.
    [TestCase("OpenRouter")]
    [TestCase("openRouter")]
    public void Catalogue_WhenConfigNamesOpenRouterAdapter_ShouldRefuseNamingTheKey(string adapter)
    {
        var config = new Dictionary<string, string?>(TranslationTestModels.Config());
        config["Translation:Models:1:Adapter"] = adapter;

        var failure = Should.Throw<InvalidOperationException>(() => new TranslationModelCatalogue(Configuration(config)));

        failure.Message.ShouldContain("Translation:Models:1:Adapter", Case.Sensitive);
        failure.Message.ShouldContain("which isn't one of HyMt2, TranslateGemma.", Case.Sensitive);
    }

    [Test]
    public void Catalogue_WhenEntriesAreValid_ShouldReadEveryField()
    {
        var config = new Dictionary<string, string?>(TranslationTestModels.Config());
        config["Translation:Models:1:Licence"] = "Gemma Terms of Use";

        var catalogue = new TranslationModelCatalogue(Configuration(config));

        catalogue.DefaultModel.ShouldBe(TranslationTestModels.HY);
        catalogue.Models.Select(model => model.Id).ShouldBe([TranslationTestModels.HY, TranslationTestModels.GEMMA]);
        var gemma = catalogue.Find(TranslationTestModels.GEMMA).ShouldNotBeNull();
        gemma.Languages.ShouldBe(["en", "th", "ja"]);
        gemma.ShouldBe(new TranslationModelOptions(
            TranslationTestModels.GEMMA, "TranslateGemma 4B", "http://llm-translategemma.test", ModelAdapter.TranslateGemma, gemma.Languages, 6000, 1, "Gemma Terms of Use"));
        catalogue.Find(TranslationTestModels.HY).ShouldNotBeNull().Licence.ShouldBeNull();
        catalogue.Find("typhoon-translate").ShouldBeNull();
    }

    // The environment form (D16): Translation__Models__0__Id and so on.
    [Test]
    public void Catalogue_WhenSetThroughEnvironmentKeys_ShouldReadThem()
    {
        var name = $"SW987_{Guid.NewGuid():N}_";
        var values = new Dictionary<string, string>
        {
            ["Translation__DefaultModel"] = "hy-mt2-1.8b",
            ["Translation__Models__0__Id"] = "hy-mt2-1.8b",
            ["Translation__Models__0__Endpoint"] = "http://llm-hymt2:8080",
            ["Translation__Models__0__Adapter"] = "HyMt2",
            ["Translation__Models__0__Languages__0"] = "en",
            ["Translation__Models__0__Languages__1"] = "th",
            ["Translation__Models__0__TimeoutMs"] = "4000",
            ["Translation__Models__0__Parallel"] = "2",
        };
        foreach (var (key, value) in values)
        {
            Environment.SetEnvironmentVariable(name + key, value);
        }
        try
        {
            var catalogue = new TranslationModelCatalogue(new ConfigurationBuilder().AddEnvironmentVariables(name).Build());

            catalogue.DefaultModel.ShouldBe("hy-mt2-1.8b");
            var model = catalogue.Models.ShouldHaveSingleItem();
            (model.Id, model.DisplayName, model.Endpoint, model.Adapter, model.TimeoutMs, model.Parallel).ShouldBe(("hy-mt2-1.8b", "hy-mt2-1.8b", "http://llm-hymt2:8080", ModelAdapter.HyMt2, 4000, 2));
            model.Languages.ShouldBe(["en", "th"]);
        }
        finally
        {
            foreach (var key in values.Keys)
            {
                Environment.SetEnvironmentVariable(name + key, null);
            }
        }
    }

    private static IConfiguration Configuration(Dictionary<string, string?> values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values).Build();

    private static List<string> Messages(Exception failure)
    {
        var messages = new List<string>();
        for (Exception? current = failure; current != null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }
        return messages;
    }
}
