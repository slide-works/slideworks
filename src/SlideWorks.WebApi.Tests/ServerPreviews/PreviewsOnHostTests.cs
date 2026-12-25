using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Images.Drafts;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

public class PreviewsOnHostTests : PreviewsOnFixture
{
    [Test]
    public void Resolve_WhenOn_ShouldGiveTheOnSideOfEachSeam()
    {
        var services = Factory.Services;
        using var scope = services.CreateScope();

        services.GetRequiredService<IServerDraws>().ShouldBeOfType<QueuedDraws>();
        services.GetRequiredService<IDrawJobs>().ShouldBeOfType<FakeDrawJobs>();
        services.GetRequiredService<IDraftEngine>().ShouldBeOfType<FakeDraftEngine>();
        scope.ServiceProvider.GetRequiredService<IDraftPictures>().ShouldNotBeOfType<NoDraftPictures>();
    }

    [Test]
    public async Task Save_WhenEveryPreviewRowIsWritten_ShouldReadBackAndCascadeFromThePreview()
    {
        (await Client.GetAsync("/api/decks")).EnsureSuccessStatusCode();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        var owner = await db.Users.Where(u => u.Email == TestUser.Sam.Email).Select(u => u.Id).SingleAsync();
        var now = Clock.GetUtcNow();
        db.Previews.Add(new Preview { Id = "pv_0000000001", OwnerId = owner, Key = "new", CreatedAt = now, ExpiresAt = now });
        db.PreviewSlides.Add(new PreviewSlide { PreviewId = "pv_0000000001", Number = 1, Hash = "h", Layout = "title" });
        db.PreviewFiles.Add(new PreviewFile { PreviewId = "pv_0000000001", Name = "a.png", ContentType = ImageTypes.PNG, BlobKey = "previews/pv_0000000001/files/x", UploadedAt = now });
        db.PictureDrafts.Add(new PictureDraft { Id = "img_0000000001", OwnerId = owner, Name = "p", BlobKey = "picture-drafts/img_0000000001", CreatedAt = now, ExpiresAt = now });
        var job = new DrawJob { Lane = DrawLane.Other, WorkJson = "{}", State = DrawState.Waiting, CreatedAt = now, WaitingSince = now, Deadline = now };
        db.DrawJobs.Add(job);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        job.Id.ShouldBePositive();
        (await db.DrawJobs.SingleAsync()).Lane.ShouldBe(DrawLane.Other);
        (await db.PictureDrafts.SingleAsync()).Id.ShouldBe("img_0000000001");
        (await db.PreviewSlides.CountAsync()).ShouldBe(1);
        (await db.PreviewFiles.CountAsync()).ShouldBe(1);
        await db.Previews.ExecuteDeleteAsync();
        (await db.PreviewSlides.CountAsync()).ShouldBe(0);
        (await db.PreviewFiles.CountAsync()).ShouldBe(0);
    }
}
