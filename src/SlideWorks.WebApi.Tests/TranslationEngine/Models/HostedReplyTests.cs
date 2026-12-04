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

    // English into Thai runs about as long as the English, so the bound is 2 times plus 20.
    [Test]
    public void Read_WhenFarLongerThanTheTextIntoThai_ShouldRefuseItAsTooLong()
    {
        var reading = HostedReply.Read($$"""{"translation": "{{new string('ก', 2 * 5 + 21)}}"}""", Request("Hello"));

        (reading.Translation, reading.Refusal).ShouldBe((null, "too-long"));
    }

    [Test]
    public void Read_WhenAtTheLengthLimitIntoThai_ShouldAcceptIt()
    {
        var reading = HostedReply.Read($$"""{"translation": "{{new string('ก', 2 * 5 + 20)}}"}""", Request("Hello"));

        reading.Refusal.ShouldBeNull();
    }

    // Japanese into English grows several times over, so it keeps the wide bound of 4 times plus 40.
    [Test]
    public void Read_WhenJapaneseIntoEnglish_ShouldKeepTheWideBound()
    {
        var atLimit = HostedReply.Read($$"""{"translation": "{{new string('a', 4 * 5 + 40)}}"}""", Request("こんにちは", from: "ja", to: "en"));
        var over = HostedReply.Read($$"""{"translation": "{{new string('a', 4 * 5 + 41)}}"}""", Request("こんにちは", from: "ja", to: "en"));

        (atLimit.Refusal, over.Refusal).ShouldBe((null, "too-long"));
    }

    // From the big screen on 2026-12-04: the model translated the context lines in front of the caption, so the screen
    // showed lines it had already shown.
    [Test]
    public void Read_WhenTheContextIsTranslatedWithTheCaption_ShouldRefuseItAsTooLong()
    {
        const string caption = "Uh yeah, but can you can say somewhat";
        const string withContext = "ใช่ ตอนนี้ดูเหมือนจะทำงานถูกต้องแล้ว ใช่ แต่ว่า floa ใช่ เปิดมันขึ้นมาก่อนแล้วมันก็ออกมา เอ่อ ใช่ แต่คุณพูดอะไรบางอย่างได้ไหม";

        var reading = HostedReply.Read($$"""{"translation": "{{withContext}}"}""", Request(caption));

        (reading.Translation, reading.Refusal).ShouldBe((null, "too-long"));
    }

    [Test]
    public void Read_WhenOnlyTheCaptionIsTranslated_ShouldAcceptIt()
    {
        var reading = HostedReply.Read("""{"translation": "เอ่อ ใช่ แต่คุณพูดอะไรบางอย่างได้ไหม"}""", Request("Uh yeah, but can you can say somewhat"));

        reading.Translation.ShouldBe("เอ่อ ใช่ แต่คุณพูดอะไรบางอย่างได้ไหม");
    }

    private static TranslationRequest Request(string text, string from = "en", string to = "th")
        => new(text, from, to, TranslationContext.None, TranslationSource.Live);
}
