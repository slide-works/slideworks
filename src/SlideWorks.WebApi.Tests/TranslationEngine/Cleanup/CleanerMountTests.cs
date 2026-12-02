using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Cleanup;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Cleanup;

// The app mounts the real cleaner in place of the old stub; it is off until Captions:Cleanup:Endpoint is set.
[TestFixture]
public class CleanerMountTests : ApiTestFixture
{
    [Test]
    public void Cleaner_WhenAppStarts_ShouldBeTheLlamaCleanerAndOff()
    {
        var cleaner = Factory.Services.GetRequiredService<ICaptionCleaner>();

        cleaner.ShouldBeOfType<LlamaCaptionCleaner>();
        cleaner.Enabled.ShouldBeFalse();
    }
}
