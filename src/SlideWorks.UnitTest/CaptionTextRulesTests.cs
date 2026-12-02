using SlideWorks.Core.Captions;

namespace SlideWorks.UnitTest;

[TestFixture]
public class CaptionTextRulesTests
{
    [Test]
    public void Apply_WhenThaiThenLatin_ShouldAddSpace()
    {
        CaptionTextRules.Apply("ใช้Docker", "th").ShouldBe("ใช้ Docker");
    }

    [Test]
    public void Apply_WhenLatinThenThai_ShouldAddSpace()
    {
        CaptionTextRules.Apply("Dockerเร็ว", "th").ShouldBe("Docker เร็ว");
    }

    [Test]
    public void Apply_WhenDigitsTouchThai_ShouldAddSpaceBothWays()
    {
        CaptionTextRules.Apply("มี3ตัว", "th").ShouldBe("มี 3 ตัว");
    }

    [Test]
    public void Apply_WhenRepeatMarkRepeated_ShouldKeepOne()
    {
        CaptionTextRules.Apply("ดีๆๆๆ", "th").ShouldBe("ดีๆ");
    }

    [Test]
    public void Apply_WhenRepeatMarksSeparatedBySpaces_ShouldKeepOne()
    {
        CaptionTextRules.Apply("ดีๆ ๆ ๆ", "th").ShouldBe("ดีๆ");
    }

    [Test]
    public void Apply_WhenRepeatMarkThenWord_ShouldAddSpace()
    {
        CaptionTextRules.Apply("ช้าๆก็ได้", "th").ShouldBe("ช้าๆ ก็ได้");
    }

    [Test]
    public void Apply_WhenSurroundingSpaces_ShouldTrim()
    {
        CaptionTextRules.Apply("  สวัสดี  ", "th").ShouldBe("สวัสดี");
    }

    [Test]
    public void Apply_WhenAsciiOnly_ShouldLeaveUntouched()
    {
        CaptionTextRules.Apply("Use Docker v2 now", "en").ShouldBe("Use Docker v2 now");
    }

    [Test]
    public void Apply_WhenLanguageIsNotThaiButTextIs_ShouldStillApply()
    {
        CaptionTextRules.Apply("ใช้Docker", "en").ShouldBe("ใช้ Docker");
    }
}
