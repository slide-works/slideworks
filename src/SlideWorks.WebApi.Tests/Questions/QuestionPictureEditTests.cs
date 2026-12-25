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

// Turning a question slide into a picture slide with a new drawing. While its round is open the edit is refused before the
// picture is copied; otherwise the copy is made before the edit takes the lock that answers wait for.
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
    public async Task Update_WhenARoundIsOpenAndTheSlideBecomesAPicture_ShouldRefuseAndNeverCopy()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        (await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/open", null)).EnsureSuccessStatusCode();
        var (draft, key, blobs) = await DrawAsync(question);
        var everCopied = false;
        // Asked before every statement, so a copy that a refusal drops again is still seen.
        _hook.Before = async _ => everCopied |= await blobs.ExistsAsync(key, CancellationToken.None);

        var error = await question.EditAsync(PictureSlots(draft), "image");

        _hook.Before = null;
        error.ShouldNotBeNull().ShouldStartWith(PollEdits.POLL_OPEN);
        error.ShouldContain("changed to another layout; close the poll first (close_poll)");
        everCopied.ShouldBeFalse();
        (await blobs.ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
        (await PictureDraftSeed.UsedInAsync(Factory, draft)).ShouldBeNull();
        using var scope = Factory.Services.CreateScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckImages.AnyAsync(i => i.Id == draft)).ShouldBeFalse();
    }

    [Test]
    public async Task Update_WhenAQuestionSlideBecomesAPicture_ShouldCopyBeforeTheLock()
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs);
        var (draft, key, blobs) = await DrawAsync(question);
        var copiedAtLastLock = false;
        _hook.Before = async sql =>
        {
            if (sql.Contains("pg_advisory_xact_lock", StringComparison.Ordinal))
            {
                copiedAtLastLock = await blobs.ExistsAsync(key, CancellationToken.None);
            }
        };

        var error = await question.EditAsync(PictureSlots(draft), "image");

        _hook.Before = null;
        error.ShouldBeNull();
        copiedAtLastLock.ShouldBeTrue();
    }

    private async Task<(string Draft, string Key, IBlobStore Blobs)> DrawAsync(LiveQuestion question)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var draft = await PictureDraftSeed.AddAsync(Factory, agent.PresenterId, Clock.GetUtcNow(), ImageSeed.Bytes("image/png"));
        return (draft, $"images/{question.Deck}/{draft}", Factory.Services.GetRequiredService<IBlobStore>());
    }

    private static string PictureSlots(string draft)
        => JsonSerializer.Serialize(new { headline = "The board", image = new { image = draft, alt = "A taskboard" } });
}
