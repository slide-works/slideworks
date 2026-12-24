using System.Diagnostics;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The in-process language detector (D6, D24). No app host: the detector is built directly, as the container builds it.
// It bounds real elapsed time, so it runs alone.
[TestFixture]
[NonParallelizable]
public class ScriptLanguageDetectorTests
{
    private readonly ScriptLanguageDetector _detector = new();

    [TestCase("ฉันขอถามได้ไหมว่าตัวอย่างนี้ใช้ได้กับทุกภาษาหรือเปล่า", "en")]
    [TestCase("สไลด์นี้ใช้ได้กับ iPhone ไหมครับ", "en")]
    public void Detect_WhenThai_ShouldBeTh(string text, string hint)
    {
        _detector.Detect(text, hint).ShouldBe("th");
    }

    [Test]
    public void Detect_WhenThaiWithEnglishProductName_ShouldBeTh()
    {
        _detector.Detect("ระบบ Slideworks นี้ทำงานอย่างไรครับ ช่วยอธิบายให้ฟังหน่อยได้ไหมครับ", "en").ShouldBe("th");
    }

    [Test]
    public void Detect_WhenEnglishWithOneThaiWord_ShouldBeEn()
    {
        _detector.Detect("What does the word สวัสดี mean when you greet someone in the morning?", "th").ShouldBe("en");
    }

    [Test]
    public void Detect_WhenKanaAndKanji_ShouldBeJa()
    {
        _detector.Detect("この機能は日本語の質問にも使えますか", "en").ShouldBe("ja");
    }

    [Test]
    public void Detect_WhenHangul_ShouldBeKo()
    {
        _detector.Detect("이 기능은 한국어 질문에도 사용할 수 있나요?", "en").ShouldBe("ko");
    }

    [Test]
    public void Detect_WhenHanAndHintYue_ShouldBeYue()
    {
        _detector.Detect("你哋嘅產品幾時可以用", "yue").ShouldBe("yue");
    }

    [Test]
    public void Detect_WhenHanAndHintZhHant_ShouldBeZhHant()
    {
        _detector.Detect("這個功能可以用嗎", "zh-Hant").ShouldBe("zh-Hant");
    }

    [Test]
    public void Detect_WhenTraditionalOnlyCharsAndHintEn_ShouldBeZhHant()
    {
        _detector.Detect("這個功能什麼時候可以開始使用", "en").ShouldBe("zh-Hant");
    }

    [Test]
    public void Detect_WhenSimplifiedOnlyCharsAndHintEn_ShouldBeZhHans()
    {
        _detector.Detect("这个功能什么时候可以开始使用", "en").ShouldBe("zh-Hans");
    }

    [Test]
    public void Detect_WhenHanWithNoTellingCharAndHintEn_ShouldBeZhHans()
    {
        _detector.Detect("你好 大家", "en").ShouldBe("zh-Hans");
    }

    [Test]
    public void Detect_WhenEnglishQuestion_ShouldBeEn()
    {
        _detector.Detect("Will the slides be shared with everyone after the talk finishes today?", "th").ShouldBe("en");
    }

    [Test]
    public void Detect_WhenSpanishQuestion_ShouldBeEs()
    {
        _detector.Detect("¿Podrían compartir las diapositivas con todos nosotros después de la charla?", "en").ShouldBe("es");
    }

    [Test]
    public void Detect_WhenFrenchQuestion_ShouldBeFr()
    {
        _detector.Detect("Est-ce que vous pouvez nous expliquer comment cette fonction marche vraiment ?", "en").ShouldBe("fr");
    }

    [Test]
    public void Detect_WhenGermanQuestion_ShouldBeDe()
    {
        _detector.Detect("Können Sie bitte erklären, wie diese Funktion im Alltag wirklich funktioniert?", "en").ShouldBe("de");
    }

    [Test]
    public void Detect_WhenItalianQuestion_ShouldBeIt()
    {
        _detector.Detect("Potete spiegarci come funziona questa funzione nella vita di tutti i giorni?", "en").ShouldBe("it");
    }

    [Test]
    public void Detect_WhenPortugueseQuestion_ShouldBePt()
    {
        _detector.Detect("Vocês podem explicar como essa funcionalidade realmente funciona no dia a dia?", "en").ShouldBe("pt");
    }

    [Test]
    public void Detect_WhenDutchQuestion_ShouldBeNl()
    {
        _detector.Detect("Kunt u uitleggen hoe deze functie in de praktijk eigenlijk werkt voor ons allemaal?", "en").ShouldBe("nl");
    }

    [Test]
    public void Detect_WhenIndonesianQuestion_ShouldBeId()
    {
        _detector.Detect("Apakah Anda bisa menjelaskan bagaimana fitur ini sebenarnya bekerja dalam kehidupan sehari-hari?", "en").ShouldBe("id");
    }

    [Test]
    public void Detect_WhenMalayQuestion_ShouldBeMs()
    {
        _detector.Detect("Bolehkah tuan menerangkan bagaimana ciri ini sebenarnya berfungsi dalam kehidupan seharian kami?", "en").ShouldBe("ms");
    }

    [Test]
    public void Detect_WhenVietnameseQuestion_ShouldBeVi()
    {
        _detector.Detect("Bạn có thể giải thích tính năng này thực sự hoạt động như thế nào trong cuộc sống hằng ngày không?", "en").ShouldBe("vi");
    }

    [Test]
    public void Detect_WhenIndonesianAndHintMs_ShouldBeMs()
    {
        _detector.Detect("Apakah Anda bisa menjelaskan bagaimana fitur ini sebenarnya bekerja dalam kehidupan sehari-hari?", "ms").ShouldBe("ms");
    }

    [TestCase("ok?", "de")]
    [TestCase("API", "fr")]
    public void Detect_WhenShortLatin_ShouldBeTheHint(string text, string hint)
    {
        _detector.Detect(text, hint).ShouldBe(hint);
    }

    [TestCase("😀😀 123 456", "ja")]
    [TestCase("12345", "vi")]
    public void Detect_WhenOnlyEmojiOrDigits_ShouldBeTheHint(string text, string hint)
    {
        _detector.Detect(text, hint).ShouldBe(hint);
    }

    [TestCase("", "es")]
    [TestCase("   ", "es")]
    public void Detect_WhenEmpty_ShouldBeTheHint(string text, string hint)
    {
        _detector.Detect(text, hint).ShouldBe(hint);
    }

    [TestCase("https://example.com/talks/สไลด์ @samrivera", "pt")]
    [TestCase("slides.example.com/questions/when", "pt")]
    [TestCase("(@sam) @sam, www.example.org (slides.example.com/talks/สไลด์)", "pt")]
    public void Detect_WhenUrlOnly_ShouldBeTheHint(string text, string hint)
    {
        _detector.Detect(text, hint).ShouldBe(hint);
    }

    [Test]
    public void Detect_WhenEnglishAroundBareDomain_ShouldIgnoreTheDomainAndBeEn()
    {
        _detector.Detect("(@sam) will the slides be shared at slides.example.com/talks/สไลด์ after the talk today?", "th").ShouldBe("en");
    }

    [Test]
    public void Detect_WhenTraditionalSentenceWithSharedCharsAndHintEn_ShouldBeZhHant()
    {
        _detector.Detect("家人來了嗎", "en").ShouldBe("zh-Hant");
    }

    [TestCase("wat is the beste plan for you", "nl", "nl")]
    [TestCase("la pizza del restaurant", "pt", "pt")]
    [TestCase("la musica del festival", "es", "es")]
    public void Detect_WhenHintIsWithinTheMarginOfTheTopGuess_ShouldBeTheHint(string text, string hint, string expected)
    {
        _detector.Detect(text, hint).ShouldBe(expected);
    }

    [Test]
    public void Detect_WhenHintIsFarBehindTheTopGuess_ShouldBeTheGuess()
    {
        _detector.Detect("Merci pour la présentation, pouvez-vous répéter la dernière partie de la démonstration ?", "de").ShouldBe("fr");
    }

    [Test]
    public void Detect_WhenAnswerIsNotACatalogueCode_ShouldBeTheHint()
    {
        _detector.Detect("Когда будут доступны слайды после выступления?", "en").ShouldBe("en");
    }

    [Test]
    public void Detect_WhenCalledFromManyThreads_ShouldGiveTheSameAnswers()
    {
        var cases = new[]
        {
            ("Will the slides be shared with everyone after the talk finishes today?", "th", "en"),
            ("Können Sie bitte erklären, wie diese Funktion im Alltag wirklich funktioniert?", "en", "de"),
            ("ฉันขอถามได้ไหมว่าตัวอย่างนี้ใช้ได้กับทุกภาษาหรือเปล่า", "en", "th"),
            ("이 기능은 한국어 질문에도 사용할 수 있나요?", "en", "ko"),
        };

        var answers = Enumerable.Range(0, 64).AsParallel().WithDegreeOfParallelism(8)
            .Select(index => (Expected: cases[index % cases.Length].Item3, Actual: _detector.Detect(cases[index % cases.Length].Item1, cases[index % cases.Length].Item2)))
            .ToList();

        answers.ShouldAllBe(answer => answer.Actual == answer.Expected);
    }

    [Test]
    public void Detect_When1000QuestionsWarm_ShouldTakeUnderASecond()
    {
        const string QUESTION = "Will the slides be shared with everyone after the talk finishes today, and will the recording be posted too?";
        _detector.Detect(QUESTION, "th");

        var clock = Stopwatch.StartNew();
        for (var index = 0; index < 1000; index++)
        {
            _detector.Detect(QUESTION, "th");
        }

        clock.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(1));
    }
}
