using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Models;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Models;

// The OpenRouter chat prompt (SW-1261 C6): stable lines in the system message, the changing ones last.
[TestFixture]
public class OpenRouterAdapterTests
{
    private static readonly OpenRouterAdapter _adapter = new();

    [Test]
    public void Build_WhenGlossaryAndContext_ShouldPutStableLinesInSystemAndRecentLast()
    {
        var context = new TranslationContext(["Next we look at the release train."], [new GlossaryTerm("release train", "ขบวนรีลีส")], ["The train leaves every Tuesday."]);

        var built = _adapter.Build(Request("So what happens if you miss it?", "en", "th", context));

        var system = built.Body.Messages[0];
        var user = built.Body.Messages[1];
        (system.Role, user.Role).ShouldBe(("system", "user"));
        system.Content.ShouldBe(
            "You translate live presentation captions from English into Thai.\n" +
            "Reply with the translation only: no notes, quotes or explanations.\n" +
            "Keep code identifiers, commands, file names and product names exactly as written.\n" +
            "Use these translations for terms:\n" +
            "release train → ขบวนรีลีส\n" +
            "This slide says:\n" +
            "Next we look at the release train.");
        user.Content.ShouldBe(
            "Recent sentences:\nThe train leaves every Tuesday.\n\n" +
            "Translate the following text into Thai, and you must ONLY output the translated result:\n\n" +
            "So what happens if you miss it?");
        built.GlossarySent.ShouldBeTrue();
    }

    [Test]
    public void Build_WhenNoGlossary_ShouldLeaveTheTermsBlockOut()
    {
        var built = _adapter.Build(Request("Hello", "en", "th", new TranslationContext(["A slide line"], [], [])));

        built.Body.Messages[0].Content.ShouldBeOfType<string>().ShouldNotContain("Use these translations");
        built.Body.Messages[0].Content.ShouldBeOfType<string>().ShouldContain("This slide says:\nA slide line");
        built.GlossarySent.ShouldBeFalse();
    }

    [Test]
    public void Build_WhenThaiTarget_ShouldNameThaiInBothPrompts()
    {
        var built = _adapter.Build(Request("Hello", "en", "th", TranslationContext.None));

        built.Body.Messages[0].Content.ShouldBeOfType<string>().ShouldContain("into Thai.");
        built.Body.Messages[1].Content.ShouldBeOfType<string>().ShouldContain("into Thai,");
    }

    [Test]
    public void Build_ShouldEndWithTheText()
    {
        var built = _adapter.Build(Request("สวัสดี Kubernetes", "th", "en", new TranslationContext([], [], ["Earlier line"])));

        built.Body.Messages[^1].Content.ShouldBeOfType<string>().ShouldEndWith("\n\nสวัสดี Kubernetes");
        built.Body.Messages.Count.ShouldBe(2);
    }

    private static TranslationRequest Request(string text, string from, string to, TranslationContext context)
        => new(text, from, to, context, TranslationSource.Live);
}
