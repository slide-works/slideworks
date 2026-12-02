using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

[TestFixture]
public class GuestLanguageTests
{
    [Test]
    public void LanguageOf_WhenGuestsAreNumbered_ShouldCycleThroughTheList()
    {
        string[] languages = ["en", "th", "ja"];

        Enumerable.Range(0, 7).Select(i => GuestLanguage.Of(languages, i)).ShouldBe(["en", "th", "ja", "en", "th", "ja", "en"]);
        GuestLanguage.Of([], 3).ShouldBeNull();
    }
}
