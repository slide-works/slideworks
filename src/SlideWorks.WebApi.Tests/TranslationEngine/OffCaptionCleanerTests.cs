using SlideWorks.Core.Captions;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The stand-in cleaner is pinned only by mounting and passing the text through, so the real cleaner replaces it without touching this.
[TestFixture]
public class OffCaptionCleanerTests : ApiTestFixture
{
    [Test]
    public async Task Cleaner_WhenMounted_ShouldPassTheTextThroughWithOff()
    {
        var cleaner = Factory.Services.GetRequiredService<ICaptionCleaner>();

        var result = await cleaner.CleanAsync(new CleanupRequest("um hello", "en", [], [], new List<DeckCorrection>()), CancellationToken.None);

        cleaner.Enabled.ShouldBeFalse();
        result.Outcome.ShouldBe(CleanupOutcome.Off);
        result.Text.ShouldBe("um hello");
    }
}
