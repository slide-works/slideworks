namespace SlideWorks.WebApi.Tests.PreviewStorage;

// A slide the check refused may hold anything, and must not stop the others.
[TestFixture]
[CancelAfter(60000)]
public class PreviewRefusedSlideTests : PreviewFixture
{
    [Test]
    public async Task Start_WhenARefusedSlideHasAnUnreadablePropertyName_ShouldStillStartTheOthers()
    {
        var preview = await OpenAsync("pg_refused001");
        var sent = Sent(PLAIN, """{"layout":"statement","\ud800":true}""");
        var refused = sent with { Slides = [sent.Slides[0], sent.Slides[1] with { Refusal = "This slide can't be read." }] };

        var run = await PreviewsAsync(previews => previews.StartAsync(preview.Id, refused, default));

        run.ToDraw.ShouldBe([1]);
    }
}
