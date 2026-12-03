using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// OpenRouterSettings (SW-1261 C1) resolved from a real host, each fixture with its own Translation:OpenRouter:ApiKey.
public static class OpenRouterSettingsTests
{
    [TestFixture]
    public class Configured : ApiTestFixture
    {
        protected override Dictionary<string, string?> ExtraConfig => new() { [OpenRouterSettings.CONFIG_KEY] = "  sk-or-v1-secret  " };

        [Test]
        public void KeySet_WhenConfigured_ShouldBeTrue()
        {
            var settings = Factory.Services.GetRequiredService<OpenRouterSettings>();

            settings.KeySet.ShouldBeTrue();
            settings.ApiKey.ShouldBe("sk-or-v1-secret");
        }
    }

    [TestFixture]
    public class Blank : ApiTestFixture
    {
        protected override Dictionary<string, string?> ExtraConfig => new() { [OpenRouterSettings.CONFIG_KEY] = "   " };

        [Test]
        public void KeySet_WhenBlank_ShouldBeFalse()
        {
            var settings = Factory.Services.GetRequiredService<OpenRouterSettings>();

            settings.KeySet.ShouldBeFalse();
            settings.ApiKey.ShouldBeNull();
        }
    }

    [TestFixture]
    public class Missing : ApiTestFixture
    {
        [Test]
        public void KeySet_WhenMissing_ShouldBeFalse()
        {
            var settings = Factory.Services.GetRequiredService<OpenRouterSettings>();

            settings.KeySet.ShouldBeFalse();
            settings.ApiKey.ShouldBeNull();
        }
    }
}
