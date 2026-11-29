using Microsoft.Extensions.Configuration;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Captions:Cleanup: read at startup, off by default, and a bad value stops the server naming its key.
[TestFixture]
public class CleanupSettingsTests
{
    [Test]
    public void Options_WhenNothingIsSet_ShouldBeOffWithDefaults()
    {
        var settings = new CleanupSettings(Configuration([]));

        settings.Options.ShouldBe(new CleanupOptions(null, "cleanup", 800, 5000, 1));
    }

    [Test]
    public void Options_WhenAppsettingsFileIsRead_ShouldHaveEmptyEndpointAndDefaults()
    {
        var configuration = new ConfigurationBuilder().AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json")).Build();

        new CleanupSettings(configuration).Options.ShouldBe(new CleanupOptions(null, "cleanup", 800, 5000, 1));
    }

    [Test]
    public void Options_WhenValuesAreSet_ShouldReadEveryField()
    {
        var settings = new CleanupSettings(Configuration(new Dictionary<string, string?>
        {
            ["Captions:Cleanup:Endpoint"] = "http://llm-cleanup.test",
            ["Captions:Cleanup:ModelId"] = "gemma-cleanup",
            ["Captions:Cleanup:TimeoutMs"] = "600",
            ["Captions:Cleanup:LateMs"] = "600",
            ["Captions:Cleanup:Parallel"] = "2",
        }));

        settings.Options.ShouldBe(new CleanupOptions("http://llm-cleanup.test", "gemma-cleanup", 600, 600, 2));
    }

    [TestCase("TimeoutMs", "0")]
    [TestCase("LateMs", "799")]
    [TestCase("Parallel", "0")]
    [TestCase("Parallel", "two")]
    [TestCase("Endpoint", "llm-cleanup.test")]
    public void Options_WhenValueIsBad_ShouldThrowNamingKey(string key, string value)
    {
        var failure = Should.Throw<InvalidOperationException>(() => new CleanupSettings(Configuration(new Dictionary<string, string?> { [$"Captions:Cleanup:{key}"] = value })));

        failure.Message.ShouldContain($"Captions:Cleanup:{key}", Case.Sensitive);
    }

    private static IConfiguration Configuration(Dictionary<string, string?> values) => new ConfigurationBuilder().AddInMemoryCollection(values).Build();
}
