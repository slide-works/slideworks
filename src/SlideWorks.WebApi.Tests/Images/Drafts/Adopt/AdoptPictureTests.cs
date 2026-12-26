using System.Diagnostics;
using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Images.Drafts.Adopt;

// Saving a slide that names a drawn picture moves the picture into that deck (C9).
public class AdoptPictureTests : PreviewsOnFixture
{
    private readonly CommandHook _hook = new();
    private readonly LostCommit _commit = new();
    private readonly DeleteHook _deletes = new();
    private McpTestClient _agent = null!;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.ConfigureAppDbContext(options => options.AddInterceptors(_hook, _commit));
        var real = services.Last(d => d.ServiceType == typeof(IBlobStore));
        services.Remove(real);
        services.AddSingleton<IBlobStore>(provider => new HookedBlobStore((IBlobStore)real.ImplementationFactory!(provider), _deletes));
    };

    [OneTimeSetUp]
    public async Task ConnectAgent() => _agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

    [OneTimeTearDown]
    public async Task DisconnectAgent() => await _agent.DisposeAsync();

    [TearDown]
    public void Unhook()
    {
        _hook.Before = null;
        _hook.Break = false;
        _commit.Armed = false;
        _deletes.Before = null;
    }

    [Test]
    public async Task AddSlide_WhenItNamesADraft_ShouldServeTheImageFromTheDeck()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var bytes = ImageSeed.Bytes("image/png");
        var draft = await DraftAsync(bytes: bytes);

        await SlideCalls.OkAsync(_agent, "add_slide", new { deck, layout = "image", slots = ImageSlide(draft) });

        using var served = await Client.GetAsync($"/api/images/{draft}");
        served.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await served.Content.ReadAsByteArrayAsync()).ShouldBe(bytes);
        (await InDeckAsync(deck, draft)).ShouldBeTrue();
        (await BlobExistsAsync($"images/{deck}/{draft}")).ShouldBeTrue();
        (await UsedInAsync(draft)).ShouldBe(deck);
        (await BlobExistsAsync($"picture-drafts/{draft}")).ShouldBeTrue();
    }

    [Test]
    public async Task AddSlide_WhenAPinNamesADraft_ShouldMoveItIntoTheDeck()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var draft = await DraftAsync();
        var slots = new { question = "Where do you lose the most time?", image = new { image = draft, alt = "A story map" } };

        await SlideCalls.OkAsync(_agent, "add_slide", new { deck, layout = "pin", slots });

        (await InDeckAsync(deck, draft)).ShouldBeTrue();
        (await BlobExistsAsync($"images/{deck}/{draft}")).ShouldBeTrue();
        (await UsedInAsync(draft)).ShouldBe(deck);
    }

    [Test]
    public async Task AddSlides_WhenThatSlideIsRefused_ShouldLeaveTheDraft()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var draft = await DraftAsync();

        // Refused by the poll check, which comes after the image check.
        var result = await SlideCalls.OkAsync(_agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "image", slots = ImageSlide(draft), poll = new { pick = "one" } },
                new { layout = "quote", slots = new { quote = "Ship it", attribution = "Sam Rivera" } },
            },
        });

        result.GetProperty("added").GetInt32().ShouldBe(1);
        result.GetProperty("slides")[0].GetProperty("error").GetString().ShouldBe("poll: only on a poll slide");
        await ShouldBeUntouchedAsync(deck, draft);
    }

    [Test]
    public async Task AddSlides_WhenTheSecondPictureOfASlideIsTaken_ShouldLeaveTheFirst()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var ids = new[] { PictureDraftSeed.NewId(), PictureDraftSeed.NewId() }.Order(StringComparer.Ordinal).ToList();
        var first = await DraftAsync(id: ids[0]);
        var second = await DraftAsync(id: ids[1]);
        var updates = 0;
        _hook.Before = async sql =>
        {
            // Another deck takes the second picture after this call has taken the first.
            if (sql.Contains("UPDATE \"PictureDrafts\"", StringComparison.Ordinal) && ++updates == 2)
            {
                _hook.Before = null;
                using var scope = Factory.Services.CreateScope();
                await scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>().PictureDrafts.Where(d => d.Id == second)
                    .ExecuteUpdateAsync(set => set.SetProperty(d => d.UsedInDeckId, "another"));
            }
        };

        var result = await SlideCalls.OkAsync(_agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "two-column", slots = TwoImages(first, second) },
                new { layout = "quote", slots = new { quote = "Ship it", attribution = "Sam Rivera" } },
            },
        });

        result.GetProperty("added").GetInt32().ShouldBe(1);
        result.GetProperty("slides")[0].GetProperty("error").GetString().ShouldBe($"two-column.right.image: unknown image {second}");
        await ShouldBeUntouchedAsync(deck, first);
    }

    [Test]
    public async Task AddSlides_WhenTwoSlidesShareADraft_ShouldKeepBoth()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var draft = await DraftAsync();

        var result = await SlideCalls.OkAsync(_agent, "add_slides", new
        {
            deck,
            slides = new object[]
            {
                new { layout = "image", slots = ImageSlide(draft) },
                new { layout = "image", slots = ImageSlide(draft) },
            },
        });

        result.GetProperty("added").GetInt32().ShouldBe(2);
        (await SlideCalls.SlidesAsync(_agent, deck)).Count.ShouldBe(2);
        (await InDeckAsync(deck, draft)).ShouldBeTrue();
        (await BlobExistsAsync($"images/{deck}/{draft}")).ShouldBeTrue();
    }

    [Test]
    public async Task UpdateSlide_WhenItNamesADraft_ShouldAdoptIt()
    {
        var deck = await SlideCalls.DeckOfQuotesAsync(_agent, "Ship it");
        var revision = (await SlideCalls.SlidesAsync(_agent, deck))[0].GetProperty("revision").GetInt64();
        var draft = await DraftAsync();

        await SlideCalls.OkAsync(_agent, "update_slide", new { deck, slide = 1, revision, layout = "image", slots = ImageSlide(draft) });

        (await InDeckAsync(deck, draft)).ShouldBeTrue();
        (await BlobExistsAsync($"images/{deck}/{draft}")).ShouldBeTrue();
        (await UsedInAsync(draft)).ShouldBe(deck);
    }

    [Test]
    public async Task AddSlide_WhenTheDraftIsSomeoneElses_ShouldSayUnknownImage()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var draft = await PictureDraftSeed.AddAsync(Factory, alex.PresenterId, Clock.GetUtcNow(), ImageSeed.Bytes("image/png"));

        var error = await SlideCalls.ErrorAsync(_agent, "add_slide", new { deck, layout = "image", slots = ImageSlide(draft) });

        error.ShouldBe($"image.image: unknown image {draft}");
        await ShouldBeUntouchedAsync(deck, draft);
    }

    [Test]
    public async Task AddSlide_WhenTheDraftHasExpired_ShouldSayUnknownImage()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var draft = await DraftAsync(lifetime: TimeSpan.Zero);

        var error = await SlideCalls.ErrorAsync(_agent, "add_slide", new { deck, layout = "image", slots = ImageSlide(draft) });

        error.ShouldBe($"image.image: unknown image {draft}");
        await ShouldBeUntouchedAsync(deck, draft);
    }

    [Test]
    public async Task AddSlide_WhenTwoDecksAtOnce_ShouldGiveItToOne()
    {
        string[] decks = [await DeckSeed.CreateDeckAsync(_agent), await DeckSeed.CreateDeckAsync(_agent)];
        var draft = await DraftAsync();
        // Both calls have passed every check before either takes the draft.
        var both = new RendezvousBlobStore.Rendezvous(2);
        _hook.Before = sql => sql.Contains("UPDATE \"PictureDrafts\"", StringComparison.Ordinal) ? both.ArriveAsync() : Task.CompletedTask;

        var results = await Task.WhenAll(decks.Select(deck => _agent.CallToolAsync("add_slide", new { deck, layout = "image", slots = ImageSlide(draft) })));

        both.Released.ShouldBeTrue();
        results.Count(r => !r.IsError).ShouldBe(1);
        var winner = results[0].IsError ? 1 : 0;
        results[1 - winner].Json.GetString().ShouldBe($"image.image: unknown image {draft}");
        (await UsedInAsync(draft)).ShouldBe(decks[winner]);
        (await BlobExistsAsync($"images/{decks[winner]}/{draft}")).ShouldBeTrue();
        (await BlobExistsAsync($"images/{decks[1 - winner]}/{draft}")).ShouldBeFalse();
        (await SlideCalls.SlidesAsync(_agent, decks[1 - winner])).ShouldBeEmpty();
    }

    [Test]
    public async Task ValidateSlide_WhenItNamesADraft_ShouldBeOkAndChangeNothing()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        var draft = await DraftAsync();

        var result = await SlideCalls.OkAsync(_agent, "validate_slide", new { deck, layout = "image", slots = ImageSlide(draft) });

        result.GetProperty("ok").GetBoolean().ShouldBeTrue(result.ToString());
        await ShouldBeUntouchedAsync(deck, draft);
    }

    // The activity entry is the last write before the commit.
    [TestCase("add_slide", false)]
    [TestCase("add_slide", true)]
    [TestCase("add_slides", false)]
    [TestCase("add_slides", true)]
    [TestCase("update_slide", false)]
    [TestCase("update_slide", true)]
    public async Task AddSlide_WhenALaterStepFails_ShouldLeaveNoCopy(string tool, bool cancelled)
    {
        var deck = await SlideCalls.DeckOfQuotesAsync(_agent, "Ship it");
        var revision = (await SlideCalls.SlidesAsync(_agent, deck))[0].GetProperty("revision").GetInt64();
        var draft = await DraftAsync();
        var copied = false;
        _hook.Before = async sql =>
        {
            if (sql.Contains("INSERT INTO \"ActivityEntries\"", StringComparison.Ordinal))
            {
                copied = await BlobExistsAsync($"images/{deck}/{draft}");
                throw cancelled ? new OperationCanceledException() : new InvalidOperationException("The write fails here.");
            }
        };

        var (isError, json) = await _agent.CallToolAsync(tool, Args(tool, deck, revision, draft));

        isError.ShouldBeTrue(json.ToString());
        _hook.Before = null;
        copied.ShouldBeTrue();
        await ShouldBeUntouchedAsync(deck, draft);
    }

    [TestCase("add_slide")]
    [TestCase("add_slides")]
    [TestCase("update_slide")]
    public async Task Save_WhenTheCommitIsAcknowledgedLost_ShouldKeepThePictureServed(string tool)
    {
        var deck = await SlideCalls.DeckOfQuotesAsync(_agent, "Ship it");
        var revision = (await SlideCalls.SlidesAsync(_agent, deck))[0].GetProperty("revision").GetInt64();
        var bytes = ImageSeed.Bytes("image/png");
        var draft = await DraftAsync(bytes: bytes);
        _commit.Armed = true;

        var (isError, json) = await _agent.CallToolAsync(tool, Args(tool, deck, revision, draft));

        isError.ShouldBeTrue(json.ToString());
        (await UsedInAsync(draft)).ShouldBe(deck, "the commit really happened");
        (await InDeckAsync(deck, draft)).ShouldBeTrue();
        (await Client.GetByteArrayAsync($"/api/images/{draft}")).ShouldBe(bytes);
    }

    // Call A copies the picture and fails. Call B, on the same deck with the same picture, waits for the deck's lock. A's
    // delete of its copy is held until B either waits on that lock or has finished, so a delete made after the lock is
    // released always lands after B's commit.
    [TestCase("add_slide", false)]
    [TestCase("add_slide", true)]
    [TestCase("add_slides", false)]
    [TestCase("add_slides", true)]
    [TestCase("update_slide", false)]
    [TestCase("update_slide", true)]
    public async Task Save_WhenAnotherCallWaitsWithTheSamePicture_ShouldLeaveItsCopy(string tool, bool databaseError)
    {
        var deck = await SlideCalls.DeckOfQuotesAsync(_agent, "Ship it");
        var revision = (await SlideCalls.SlidesAsync(_agent, deck))[0].GetProperty("revision").GetInt64();
        var bytes = ImageSeed.Bytes("image/png");
        var draft = await DraftAsync(bytes: bytes);
        var key = $"images/{deck}/{draft}";
        // The first statement of each tool that comes after the copy and runs outside a save of its own.
        var late = tool == "update_slide" ? "\"DeckTranslationSettings\"" : "UPDATE \"Slides\"";
        var copied = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var fail = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _hook.Before = async sql =>
        {
            if (!sql.Contains(late, StringComparison.Ordinal) || !await BlobExistsAsync(key))
            {
                return;
            }

            _hook.Before = null;
            copied.SetResult();
            await fail.Task;
            if (!databaseError)
            {
                throw new InvalidOperationException("The write fails here.");
            }

            _hook.Break = true;
        };
        var first = _agent.CallToolAsync(tool, Args(tool, deck, revision, draft));
        await Task.WhenAny(copied.Task, first);
        copied.Task.IsCompleted.ShouldBeTrue("the first call never reached its late statement");
        var second = _agent.CallToolAsync("add_slide", new { deck, layout = "image", slots = ImageSlide(draft) });
        var deleted = false;
        _deletes.Before = async deleting =>
        {
            if (deleting != key)
            {
                return;
            }

            _deletes.Before = null;
            var waited = Stopwatch.StartNew();
            while (!second.IsCompleted && !await WaitsForLockAsync($"deck:{deck}"))
            {
                waited.Elapsed.ShouldBeLessThan(Gate.DefaultLimit, "the second call neither waited for the lock nor finished");
                await Task.Delay(TimeSpan.FromMilliseconds(10));
            }

            deleted = true;
        };

        fail.SetResult();

        (await first).IsError.ShouldBeTrue();
        var (isError, json) = await second;
        isError.ShouldBeFalse(json.ToString());
        deleted.ShouldBeTrue();
        (await Client.GetByteArrayAsync($"/api/images/{draft}")).ShouldBe(bytes);
    }

    [Test]
    public async Task AddSlide_WhenAnEditorOfASharedDeck_ShouldUseTheirOwnDraftAndNotTheOwners()
    {
        var deck = await DeckSeed.CreateDeckAsync(_agent);
        await SlideCalls.OkAsync(_agent, "set_sharing", new { deck, level = "named", person = TestUser.Alex.Email, access = "write" });
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var owners = await DraftAsync();
        var own = await PictureDraftSeed.AddAsync(Factory, alex.PresenterId, Clock.GetUtcNow(), ImageSeed.Bytes("image/png"));

        var error = await SlideCalls.ErrorAsync(alex, "add_slide", new { deck, layout = "image", slots = ImageSlide(owners) });
        await SlideCalls.OkAsync(alex, "add_slide", new { deck, layout = "image", slots = ImageSlide(own) });

        error.ShouldBe($"image.image: unknown image {owners}");
        await ShouldBeUntouchedAsync(deck, owners);
        (await UsedInAsync(own)).ShouldBe(deck);
        (await InDeckAsync(deck, own)).ShouldBeTrue();
    }

    private static object Args(string tool, string deck, long revision, string draft) => tool switch
    {
        "add_slide" => new { deck, layout = "image", slots = ImageSlide(draft) },
        "add_slides" => new { deck, slides = new[] { new { layout = "image", slots = ImageSlide(draft) } } },
        _ => new { deck, slide = 1, revision, layout = "image", slots = ImageSlide(draft) },
    };

    private async Task<bool> WaitsForLockAsync(string name)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        return await db.Database.SqlQuery<bool>($"""
            SELECT EXISTS (
                SELECT 1 FROM pg_locks
                WHERE locktype = 'advisory' AND NOT granted
                  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
                  AND ((classid::bigint << 32) | objid::bigint) = hashtext({name})::bigint) AS "Value"
            """).SingleAsync();
    }

    private static object ImageSlide(string id) => new { headline = "The board", image = new { image = id, alt = "A taskboard" } };

    private static object TwoImages(string left, string right) => new
    {
        headline = "Before and after",
        left = new { image = new { image = left, alt = "Before" } },
        right = new { image = new { image = right, alt = "After" } },
    };

    private Task<string> DraftAsync(byte[]? bytes = null, TimeSpan? lifetime = null, string? id = null)
        => PictureDraftSeed.AddAsync(Factory, _agent.PresenterId, Clock.GetUtcNow(), bytes ?? ImageSeed.Bytes("image/png"), lifetime, id);

    private Task<string?> UsedInAsync(string draft) => PictureDraftSeed.UsedInAsync(Factory, draft);

    private Task<bool> BlobExistsAsync(string key) => Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(key, CancellationToken.None);

    private async Task<bool> InDeckAsync(string deck, string image)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckImages.AnyAsync(i => i.Id == image && i.DeckId == deck);
    }

    // No deck has the draft, and this deck got neither an image nor a file.
    private async Task ShouldBeUntouchedAsync(string deck, string draft)
    {
        (await UsedInAsync(draft)).ShouldBeNull();
        (await InDeckAsync(deck, draft)).ShouldBeFalse();
        (await BlobExistsAsync($"images/{deck}/{draft}")).ShouldBeFalse();
        (await BlobExistsAsync($"picture-drafts/{draft}")).ShouldBeTrue();
    }
}
