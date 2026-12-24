using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Questions;

// Turning a question slide into a picture slide while its round is open: the drawn picture is copied before the edit takes
// the lock that answers wait for, and the refusal drops the copy.
public class QuestionPictureEditTests : PreviewsOnFixture
{
    private readonly CommandHook _hook = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_hook));
    };

    [TearDown]
    public void Unhook() => _hook.Before = null;

    [Test]
    public async Task Update_WhenARoundIsOpenAndTheSlideBecomesAPicture_ShouldCopyBeforeTheLockAndKeepNothing()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        (await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null)).EnsureSuccessStatusCode();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var draft = await PictureDraftSeed.AddAsync(Factory, agent.PresenterId, Clock.GetUtcNow(), ImageSeed.Bytes("image/png"));
        var key = $"images/{question.Deck}/{draft}";
        var blobs = Factory.Services.GetRequiredService<IBlobStore>();
        var copiedAtLastLock = false;
        _hook.Before = async sql =>
        {
            if (sql.Contains("pg_advisory_xact_lock", StringComparison.Ordinal))
            {
                copiedAtLastLock = await blobs.ExistsAsync(key, CancellationToken.None);
            }
        };

        var slots = JsonSerializer.Serialize(new { headline = "The board", image = new { image = draft, alt = "A taskboard" } });
        var error = await question.EditAsync(slots, "image");

        _hook.Before = null;
        error.ShouldNotBeNull().ShouldStartWith(PollEdits.POLL_OPEN);
        copiedAtLastLock.ShouldBeTrue();
        (await blobs.ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
        (await PictureDraftSeed.UsedInAsync(Factory, draft)).ShouldBeNull();
        using var scope = Factory.Services.CreateScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckImages.AnyAsync(i => i.Id == draft)).ShouldBeFalse();
    }
}
