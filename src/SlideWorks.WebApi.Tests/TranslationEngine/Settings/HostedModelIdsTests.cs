using SlideWorks.WebApi.Features.TranslationEngine.Settings;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// The Id of an OpenRouter model an admin adds (SW-1261 C4, D17).
[TestFixture]
public class HostedModelIdsTests
{
    private static readonly IReadOnlySet<string> NONE = new HashSet<string>();

    [Test]
    public void For_WhenGoogleModel_ShouldBeOrGeminiFlashLite()
    {
        HostedModelIds.For("google/gemini-2.5-flash-lite", NONE).ShouldBe("or-gemini-2.5-flash-lite");
    }

    [Test]
    public void For_WhenNameHasColonAndCapitals_ShouldLowercaseAndDash()
    {
        HostedModelIds.For("meta/Llama-3.3:Free", NONE).ShouldBe("or-llama-3.3-free");
        HostedModelIds.For("acme/--A__B::C--", NONE).ShouldBe("or-a-b-c");
    }

    [Test]
    public void For_WhenTaken_ShouldAppendTheFirstFreeSuffix()
    {
        var taken = new HashSet<string> { "or-gpt-4.1-nano", "or-gpt-4.1-nano-2", "or-gpt-4.1-nano-4" };

        HostedModelIds.For("openai/gpt-4.1-nano", taken).ShouldBe("or-gpt-4.1-nano-3");
    }

    [Test]
    public void For_WhenVeryLong_ShouldCutTo100BeforeTheSuffix()
    {
        var model = "acme/" + new string('a', 150);
        var cut = "or-" + new string('a', 97);

        HostedModelIds.For(model, NONE).ShouldBe(cut);
        cut.Length.ShouldBe(100);
        HostedModelIds.For(model, new HashSet<string> { cut }).ShouldBe(cut + "-2");
    }
}
