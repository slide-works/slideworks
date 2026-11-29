using SlideWorks.WebApi.Features.LiveSpeech;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

[TestFixture]
public class SpeechModelSeedTests
{
    [Test]
    public void Load_WhenSeedFileRead_ShouldListAnActiveEnglishModelAndOneVad()
    {
        var models = SpeechModelSeed.Load();

        models.Where(m => m.Purpose == "stt" && m.Active && m.Languages.Contains("en")).ShouldNotBeEmpty();
        models.Where(m => m.Purpose == "vad").ShouldHaveSingleItem().Active.ShouldBeTrue();
    }

    [Test]
    public void Load_WhenSeedFileRead_ShouldGiveEveryModelWholeFiles()
    {
        foreach (var model in SpeechModelSeed.Load())
        {
            model.Id.ShouldNotBeNullOrWhiteSpace();
            model.Files.ShouldNotBeEmpty(model.Id);
            foreach (var file in model.Files)
            {
                file.Url.ShouldStartWith("https://", Case.Sensitive, model.Id);
                file.Sha256.ShouldMatch("^[0-9a-f]{64}$", model.Id);
                file.Bytes.ShouldBeGreaterThan(0, model.Id);
            }
        }
    }
}
