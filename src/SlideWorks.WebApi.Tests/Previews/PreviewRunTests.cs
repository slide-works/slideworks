using System.Text.Json;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

[TestFixture]
[CancelAfter(60000)]
public class PreviewRunTests : PreviewFixture
{
    [Test]
    public async Task Start_WhenTheSamePage_ShouldKeepTheAddress()
    {
        var first = await OpenAsync("pg_address001");
        await DrawAsync(await StartAsync(first.Id, PLAIN));

        var again = await OpenAsync("pg_address001");
        var run = await StartAsync(again.Id, PLAIN);
        var someoneElses = await OpenAsync("pg_address001", TestUser.Alex);

        again.Id.ShouldBe(first.Id);
        again.Id.ShouldMatch("^pv_[0-9A-Za-z]{10}$");
        (run.Run, run.ToDraw.Count, run.Kept.Count).ShouldBe((2, 0, 1));
        someoneElses.Id.ShouldNotBe(first.Id);
    }

    [Test]
    public async Task Start_WhenOneSlideChanged_ShouldKeepTheOtherPictures()
    {
        var preview = await OpenAsync("pg_changed001");
        await DrawAsync(await StartAsync(preview.Id, PLAIN, OTHER));
        var before = await KeysAsync(preview.Id);

        var run = await StartAsync(preview.Id, PLAIN, Slide("Changed"));
        var after = await KeysAsync(preview.Id);
        var pictures = await PreviewsAsync(previews => previews.PicturesAsync(run, default));

        run.Kept.ShouldBe([1]);
        run.ToDraw.ShouldBe([2]);
        before.Count.ShouldBe(2);
        after.ShouldHaveSingleItem().ShouldBe(before[0]);
        (await StoredAsync(before[0]), await StoredAsync(before[1])).ShouldBe((true, false));
        pictures.ShouldHaveSingleItem().Number.ShouldBe(1);
    }

    [Test]
    public async Task Start_WhenASlideWasDropped_ShouldDrawTheRestAndDeleteEveryPicture()
    {
        var preview = await OpenAsync("pg_dropped001");
        await DrawAsync(await StartAsync(preview.Id, PLAIN, OTHER));
        var before = await KeysAsync(preview.Id);

        var run = await StartAsync(preview.Id, PLAIN);

        run.ToDraw.ShouldBe([1]);
        before.Count.ShouldBe(2);
        (await StoredAsync(before[0]), await StoredAsync(before[1])).ShouldBe((false, false));
        (await ViewAsync(preview.Id)).GetProperty("slides").GetArrayLength().ShouldBe(1);
    }

    [Test]
    public async Task Start_WhenAnImageWasReplaced_ShouldDrawItsSlideAgain()
    {
        var preview = await OpenAsync("pg_image00001");
        await PutAsync(preview.UploadUrl, "chart.png", SampleImage.Png());
        await DrawAsync(await StartAsync(preview.Id, PLAIN, Pictured("chart.png")));
        var unchanged = await StartAsync(preview.Id, PLAIN, Pictured("chart.png"));

        Clock.Advance(TimeSpan.FromSeconds(1));
        await PutAsync(preview.UploadUrl, "chart.png", SampleImage.Png());
        var replaced = await StartAsync(preview.Id, PLAIN, Pictured("chart.png"));

        unchanged.Kept.ShouldBe([1, 2]);
        replaced.Kept.ShouldBe([1]);
        replaced.ToDraw.ShouldBe([2]);
    }

    [Test]
    public async Task SlideDrawn_WhenANewerRunStarted_ShouldDoNothing()
    {
        var preview = await OpenAsync("pg_newer00001");
        var older = await StartAsync(preview.Id, PLAIN, OTHER);
        await PreviewsAsync(previews => previews.SlideDrawnAsync(older, 2, Drawn(), default));
        var newer = await StartAsync(preview.Id, Slide("Newer"), OTHER);
        var keys = await KeysAsync(preview.Id);

        var drawing = await PreviewsAsync(previews => previews.SlideDrawingAsync(older, 1, default));
        var drawn = await PreviewsAsync(previews => previews.SlideDrawnAsync(older, 1, Drawn(), default));
        var failed = await PreviewsAsync(previews => previews.SlideFailedAsync(older, 1, "no", default));
        var ended = await PreviewsAsync(previews => previews.EndAsync(older, false, default));
        var pictures = await PreviewsAsync(previews => previews.PicturesAsync(older, default));
        var view = await ViewAsync(preview.Id);

        (drawing, drawn, failed, ended).ShouldBe((false, false, false, false));
        pictures.ShouldBeEmpty();
        newer.Kept.ShouldBe([2]);
        (await KeysAsync(preview.Id)).ShouldBe(keys);
        // The losing draw was put, and did not stay.
        PutsFor(preview.Id).Count.ShouldBe(2);
        (await StoredForAsync(preview.Id)).ShouldBe(keys);
        view.GetProperty("state").GetString().ShouldBe("drawing");
        view.GetProperty("slides").EnumerateArray().Select(s => s.GetProperty("state").GetString()).ShouldBe(["waiting", "drawn"]);
    }

    [Test]
    public async Task Start_WhenABlobCannotBeDeleted_ShouldStillStartAndDeleteTheOthers()
    {
        var preview = await OpenAsync("pg_stuck00002");
        await DrawAsync(await StartAsync(preview.Id, PLAIN, OTHER, Slide("Third")));
        var before = await KeysAsync(preview.Id);

        Blobs.RefuseNextDelete();
        var run = await StartAsync(preview.Id, Slide("One"), Slide("Two"), Slide("Three"));

        run.ToDraw.ShouldBe([1, 2, 3]);
        before.Count.ShouldBe(3);
        (await KeysAsync(preview.Id)).ShouldBeEmpty();
        before.ShouldContain((await StoredForAsync(preview.Id)).ShouldHaveSingleItem());
    }

    [Test]
    public async Task Start_WhenADeepDiveMarkedInAnyCaseChanged_ShouldDrawTheDividersAgain()
    {
        var preview = await OpenAsync("pg_deep000001");
        static string Dive(string headline)
            => JsonSerializer.Serialize(new { layout = "statement", slots = new { statement = headline }, Deep_Dive = true });
        await DrawAsync(await StartAsync(preview.Id, PLAIN, Dive("Before")));

        var run = await StartAsync(preview.Id, PLAIN, Dive("After"));

        run.Kept.ShouldBeEmpty();
        run.ToDraw.ShouldBe([1, 2]);
    }

    [Test]
    public async Task Start_WhenThePreviewExpired_ShouldBeNotFound()
    {
        var preview = await OpenAsync("pg_late000001");

        Clock.Advance(TimeSpan.FromHours(24));

        await Should.ThrowAsync<NotFoundException>(() => StartAsync(preview.Id, PLAIN));
        await Should.ThrowAsync<NotFoundException>(() => PreviewsAsync(previews => previews.MissingImagesAsync(preview.Id, ["a.png"], default)));
    }

    [Test]
    public async Task End_WhenStopped_ShouldLeaveNoSlideDrawing()
    {
        var preview = await OpenAsync("pg_stopped001");
        var run = await StartAsync(preview.Id, PLAIN);
        await PreviewsAsync(previews => previews.SlideDrawingAsync(run, 1, default));

        await PreviewsAsync(previews => previews.EndAsync(run, false, default));
        var view = await ViewAsync(preview.Id);

        view.GetProperty("state").GetString().ShouldBe("stopped");
        view.GetProperty("slides")[0].GetProperty("state").GetString().ShouldBe("waiting");
    }

    [Test]
    public async Task Open_WhenTheOldPreviewExpired_ShouldStartEmptyAndDeleteItsBlobs()
    {
        var preview = await OpenAsync("pg_expired001");
        await PutAsync(preview.UploadUrl, "chart.png", SampleImage.Png());
        var run = await StartAsync(preview.Id, Pictured("chart.png"));
        await DrawAsync(run);
        var before = await KeysAsync(preview.Id);

        Clock.Advance(TimeSpan.FromHours(25));
        await OpenAsync("pg_expired001");
        var view = await ViewAsync(preview.Id);
        var late = await PreviewsAsync(previews => previews.SlideFailedAsync(run, 1, "late", default));

        before.Count.ShouldBe(2);
        (await StoredAsync(before[0]), await StoredAsync(before[1])).ShouldBe((false, false));
        (view.GetProperty("state").GetString(), view.GetProperty("slides").GetArrayLength()).ShouldBe(("empty", 0));
        late.ShouldBeFalse();
    }

    [Test]
    public async Task Load_WhenTheSlideNamesOneImage_ShouldGiveEveryNameAndOnlyItsFile()
    {
        var preview = await OpenAsync("pg_load000001");
        await PutAsync(preview.UploadUrl, "chart.png", SampleImage.Png());
        await PutAsync(preview.UploadUrl, "other.png", SampleImage.Png());
        var run = await StartAsync(preview.Id, PLAIN, Pictured("chart.png"));
        var work = new PageSlideWork(preview.Id, run.Run, 2);

        var drawing = await InScopeAsync((IPageSlideSource source) => source.LoadAsync(work, default));
        var stale = await InScopeAsync((IPageSlideSource source) => source.LoadAsync(work with { Run = run.Run - 1 }, default));
        var missing = await PreviewsAsync(previews => previews.MissingImagesAsync(preview.Id, ["chart.png", "no.png"], default));
        var owner = (await ActorAsync(TestUser.Sam)).PresenterId!.Value;
        var files = await InScopeAsync((IPreviewFiles previewFiles) => previewFiles.FilesAsync(owner, "pg_load000001", ["other.png", "no.png"], default));
        await using var content = await files.ShouldHaveSingleItem().OpenAsync(default);
        using var bytes = new MemoryStream();
        await content.CopyToAsync(bytes);

        stale.ShouldBeNull();
        drawing.ShouldNotBeNull();
        (drawing.TemplateRef, drawing.TemplateVersion, drawing.Title, drawing.Number).ShouldBe(("talk", 0, "Release numbers", 2));
        JsonSerializer.Deserialize<JsonElement>(drawing.SlidesJson).GetArrayLength().ShouldBe(2);
        drawing.ImageNames.Order().ShouldBe(["chart.png", "other.png"]);
        drawing.Files.ShouldHaveSingleItem().Name.ShouldBe("chart.png");
        missing.ShouldBe(["no.png"]);
        bytes.ToArray().ShouldBe(SampleImage.Png());
    }
}
