using SlideWorks.WebApi.Features.DeckFiles;

namespace SlideWorks.WebApi.Tests.DeckFiles;

[TestFixture]
public class DeckFileNamesTests
{
    private const string EMOJI = "😀";
    private const string THAI = "กี่";

    [Test]
    public void Number_WhenTheNameIsAtTheLimit_ShouldKeepItsExtension()
    {
        // " (2).pdf" leaves room to cut inside the emoji, so the whole of it goes.
        var name = new string('a', DeckFileLimits.NAME_MAX - 4 - 5) + EMOJI + "aaa.pdf";
        name.Length.ShouldBe(DeckFileLimits.NAME_MAX);

        var numbered = DeckFileNames.FirstFree(name, [name]);

        numbered.ShouldBe(new string('a', 111) + " (2).pdf");
    }

    [Test]
    public void Number_WhenTheCutFallsInAThaiCluster_ShouldDropTheWholeCluster()
    {
        var name = new string('a', 111 - 1) + THAI + "abc.pdf";

        var numbered = DeckFileNames.FirstFree(name, [name]);

        numbered.ShouldBe(new string('a', 110) + " (2).pdf");
    }

    [Test]
    public void Number_WhenTheExtensionIsVeryLong_ShouldCountItAsPartOfTheName()
    {
        var name = "a." + new string('x', 110);

        var numbered = DeckFileNames.FirstFree(name, [name]);

        numbered.ShouldBe(name + " (2)");
    }

    [TestCase("notes.pdf", "notes (3).pdf")]
    [TestCase("other.pdf", "other.pdf")]
    [TestCase(".env", ".env (2)")]
    public void Number_ShouldTakeTheFirstFree(string name, string expected)
    {
        DeckFileNames.FirstFree(name, ["Notes.pdf", "NOTES (2).pdf", ".env"]).ShouldBe(expected);
    }

    [TestCase("notes (2).pdf", "notes (2) (2).pdf")]
    [TestCase("Report (2026).pdf", "Report (2026) (2).pdf")]
    public void Number_WhenTheNameEndsInANumber_ShouldKeepIt(string name, string expected)
    {
        DeckFileNames.FirstFree(name, [name]).ShouldBe(expected);
    }

    [TestCase("a.pdf", "PDF")]
    [TestCase("a.tar.gz", "GZ")]
    [TestCase("a.sketch", "FILE")]
    [TestCase("a.c++", "FILE")]
    [TestCase("README", "FILE")]
    [TestCase("a.", "FILE")]
    public void Kind_ShouldBeTheShortExtension(string name, string expected)
    {
        DeckFileNames.KindOf(name).ShouldBe(expected);
    }

    [TestCase(1, "1 B")]
    [TestCase(86016, "84 KB")]
    [TestCase(1023, "1023 B")]
    [TestCase(1024, "1 KB")]
    [TestCase(1_048_524, "1023.9 KB")]
    [TestCase(1_048_525, "1 MB")]
    [TestCase(1_048_575, "1 MB")]
    [TestCase(1_048_576, "1 MB")]
    [TestCase(1_258_291, "1.2 MB")]
    [TestCase(DeckFileLimits.BYTES_MAX, "50 MB")]
    public void Size_ShouldReadInTheNearestUnit(long bytes, string expected)
    {
        DeckFileNames.SizeLabel(bytes).ShouldBe(expected);
    }

    [TestCase("")]
    [TestCase(".")]
    [TestCase("..")]
    [TestCase("a/b")]
    [TestCase("a\\b")]
    [TestCase("a\nb")]
    [TestCase(null)]
    public void Check_WhenTheNameCannotBeUsed_ShouldRefuse(string? name)
    {
        Should.Throw<DeckFileRefusedException>(() => DeckFileNames.Check(name)).Error.ShouldBe("file_name_invalid");
    }

    [Test]
    public void Check_WhenTheNameIsTooLong_ShouldRefuse()
    {
        DeckFileNames.Check(new string('a', DeckFileLimits.NAME_MAX)).Length.ShouldBe(DeckFileLimits.NAME_MAX);

        Should.Throw<DeckFileRefusedException>(() => DeckFileNames.Check(new string('a', DeckFileLimits.NAME_MAX + 1)));
    }
}
