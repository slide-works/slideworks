using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Models;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Models;

// HostedReply: an OpenRouter reply is a translation only when it is the asked-for JSON, not far longer than the text and,
// for a non-Latin target, free of English the text did not have.
[TestFixture]
public class HostedReplyTests
{
    private const string SPEECH = "Okay, now I've saved some time. Why, uh, it";
    private const string THAI = "โอเค ตอนนี้ผมประหยัดเวลาได้บ้างแล้ว ทำไม ออ มัน";

    [Test]
    public void Read_WhenJson_ShouldReturnTheTranslation()
    {
        var reading = HostedReply.Read($$"""{"translation": " {{THAI}} "}""", Request(SPEECH));

        (reading.Translation, reading.Refusal).ShouldBe((THAI, null));
    }

    [Test]
    public void Read_WhenJsonInACodeFence_ShouldReturnTheTranslation()
    {
        var reading = HostedReply.Read($$"""
            ```json
            {"translation": "{{THAI}}"}
            ```
            """, Request(SPEECH));

        reading.Translation.ShouldBe(THAI);
    }

    [Test]
    public void Read_WhenTheModelAnswersBack_ShouldRefuseItAsNotJson()
    {
        var reading = HostedReply.Read($"I can only translate the caption text, so I'll translate what you've given me here: {THAI}", Request(SPEECH));

        (reading.Translation, reading.Refusal).ShouldBe((null, "not-json"));
    }

    [TestCase("""{"text": "สวัสดี"}""")]
    [TestCase("""{"translation": ""}""")]
    [TestCase("""{"translation": 3}""")]
    [TestCase("""{"translation": "สวัสดี" """)]
    public void Read_WhenNotTheAskedForJson_ShouldRefuseIt(string content)
    {
        HostedReply.Read(content, Request("Hello")).Refusal.ShouldBe("not-json");
    }

    [Test]
    public void Read_WhenJsonHoldsEnglishAroundAThaiTranslation_ShouldRefuseItAsStrayLatin()
    {
        var reading = HostedReply.Read($$"""{"translation": "Here is the translation: {{THAI}}"}""", Request(SPEECH));

        (reading.Translation, reading.Refusal).ShouldBe((null, "stray-latin"));
    }

    [Test]
    public void Read_WhenLatinWordsComeFromTheTextGlossaryOrSlide_ShouldAcceptThem()
    {
        var context = new TranslationContext(["Deploy with Helm charts"], [new GlossaryTerm("release train", "ขบวนรีลีส")], []);
        var request = new TranslationRequest("Use kubectl and the release train", "en", "th", context, TranslationSource.Live);

        var reading = HostedReply.Read("""{"translation": "ใช้ kubectl กับ release train และ Helm charts"}""", request);

        reading.Translation.ShouldBe("ใช้ kubectl กับ release train และ Helm charts");
    }

    [Test]
    public void Read_WhenLatinTarget_ShouldNotCountLatinWords()
    {
        var reading = HostedReply.Read("""{"translation": "Okay, now I have saved some time"}""", Request(THAI, from: "th", to: "en"));

        reading.Translation.ShouldBe("Okay, now I have saved some time");
    }

    [Test]
    public void Read_WhenFarLongerThanTheText_ShouldRefuseItAsTooLong()
    {
        var reading = HostedReply.Read($$"""{"translation": "{{new string('ก', 4 * 5 + 41)}}"}""", Request("Hello"));

        (reading.Translation, reading.Refusal).ShouldBe((null, "too-long"));
    }

    [Test]
    public void Read_WhenAtTheLengthLimit_ShouldAcceptIt()
    {
        var reading = HostedReply.Read($$"""{"translation": "{{new string('ก', 4 * 5 + 40)}}"}""", Request("Hello"));

        reading.Refusal.ShouldBeNull();
    }

    private static TranslationRequest Request(string text, string from = "en", string to = "th")
        => new(text, from, to, TranslationContext.None, TranslationSource.Live);
}
