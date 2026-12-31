using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// Which word cloud or open question is at a slide (SW-619 C11): the slide's own, or a quick poll asked on it. The quick
// polls are seeded on the deck's first slide, a quote, unless a test says otherwise.
[TestFixture]
[CancelAfter(60000)]
public class OpenQuestionsTests : PollTestFixture
{
    private const string WORD_CLOUD_SLOTS = """{"question":"One word?"}""";

    private QuickPollSeed Quick => new(Factory.Services);

    [Test]
    public async Task At_WhenAQuickWordCloudIsCurrent_ShouldGiveIt()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Cloud, "Your word?");
        var responseId = await ResponseOfAsync(quick.Id);

        var found = await AtAsync(seeded.DeckId, seeded.OtherSlide);

        found.ShouldBe(new OpenQuestionAt(OpenResponseKind.WordCloud, """{"question":"Your word?"}""", seeded.OtherSlide, null, quick.Id, responseId));
    }

    [Test]
    public async Task At_WhenTheSlideHasItsOwn_ShouldGiveTheSlides()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.Slide, QuickPreset.Text);
        (await AtAsync(seeded.DeckId, seeded.Slide))!.QuickPollId.ShouldBe(quick.Id);
        await Rows.LayoutAsync(seeded.SlideId, "word-cloud", WORD_CLOUD_SLOTS);

        var found = await AtAsync(seeded.DeckId, seeded.Slide);

        found.ShouldBe(new OpenQuestionAt(OpenResponseKind.WordCloud, WORD_CLOUD_SLOTS, seeded.Slide, seeded.SlideId, null, null));
    }

    [Test]
    public async Task At_WhenTheQuickPollIsDismissedOrAskedElsewhere_ShouldGiveNothing()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Cloud);
        (await AtAsync(seeded.DeckId, seeded.OtherSlide)).ShouldNotBeNull();
        (await AtAsync(seeded.DeckId, seeded.Slide)).ShouldBeNull();

        await Quick.DismissAsync(quick.Id);

        (await AtAsync(seeded.DeckId, seeded.OtherSlide)).ShouldBeNull();
        using var response = await Client.GetAsync($"/api/decks/{seeded.DeckId}/slides/{seeded.OtherSlide}/response");
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task OnSlide_WhenAQuickWordCloudIsCurrent_ShouldNeverReachIt()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Cloud);
        var round = await Quick.OpenRoundAsync(quick.Id);
        var route = $"/api/decks/{seeded.DeckId}/slides/{seeded.OtherSlide}/response";
        using var view = await Client.GetAsync(route);
        view.StatusCode.ShouldBe(HttpStatusCode.OK, await view.Content.ReadAsStringAsync());
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);

        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            (await scope.ServiceProvider.GetRequiredService<OpenQuestions>().OnSlideAsync(seeded.DeckId, seeded.OtherSlide)).ShouldBeNull();
        }
        foreach (var action in new[] { "open", "close", "new-round" })
        {
            using var response = await Client.PostAsync($"{route}/{action}", null);
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound, action);
        }
        using var time = await Client.PostAsJsonAsync($"{route}/time", new { seconds = 10 });
        time.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        foreach (var tool in new[] { "open_word_cloud", "close_word_cloud" })
        {
            var (isError, text) = await agent.CallToolAsync(tool, new { deck = seeded.DeckId, slide = seeded.OtherSlide });
            isError.ShouldBe(true, tool);
            text.ToString().ShouldContain(OpenResponseControls.NOT_AN_OPEN_RESPONSE);
        }
        (await RoundAsync(round.Id)).ClosedAt.ShouldBeNull();
    }

    [Test]
    public async Task At_WhenAGuestSendsWordsToAQuickWordCloud_ShouldStoreAndShowThem()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Cloud);
        var round = await Quick.OpenRoundAsync(quick.Id);
        var guest = GuestCookie.NewId();
        await JoinAsync(seeded.SessionId, guest);
        var route = $"/api/join/{seeded.Code}/slides/{seeded.OtherSlide}";

        using var sent = await Client.SendAsync(AsGuest(HttpMethod.Put, $"{route}/words", guest, new { round = round.Id, revision = 0, words = new[] { "Calm" } }));

        sent.StatusCode.ShouldBe(HttpStatusCode.OK, await sent.Content.ReadAsStringAsync());
        using var read = await Client.SendAsync(AsGuest(HttpMethod.Get, $"{route}/response", guest));
        var body = await read.Content.ReadFromJsonAsync<JsonElement>();
        (body.GetProperty("kind").GetString(), body.GetProperty("question").GetString(), body.GetProperty("mineWords")[0].GetString())
            .ShouldBe(("word-cloud", "", "Calm"));
        using var hidden = await Client.PostAsync($"/api/decks/{seeded.DeckId}/slides/{seeded.OtherSlide}/response/entries/1/hide", null);
        var control = await hidden.Content.ReadFromJsonAsync<JsonElement>();
        control.GetProperty("entries")[0].GetProperty("hidden").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task At_WhenAGuestAnswersAQuickShortTextWithNoQuestion_ShouldStoreAndShowIt()
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, QuickPreset.Text);
        var round = await Quick.OpenRoundAsync(quick.Id);
        var guest = GuestCookie.NewId();
        await JoinAsync(seeded.SessionId, guest);
        var route = $"/api/join/{seeded.Code}/slides/{seeded.OtherSlide}";

        using var sent = await Client.SendAsync(AsGuest(HttpMethod.Put, $"{route}/answer", guest, new { round = round.Id, revision = 0, text = "Small steps" }));

        sent.StatusCode.ShouldBe(HttpStatusCode.OK, await sent.Content.ReadAsStringAsync());
        using var read = await Client.SendAsync(AsGuest(HttpMethod.Get, $"{route}/response", guest));
        var body = await read.Content.ReadFromJsonAsync<JsonElement>();
        (body.GetProperty("kind").GetString(), body.GetProperty("question").GetString(), body.GetProperty("mineText").GetString())
            .ShouldBe(("open-text", "", "Small steps"));
    }

    [Test]
    public async Task Start_WhenTheWordCloudOrShortTextPresetIsAsked_ShouldSayItIsNotAvailableYet()
    {
        var seeded = await SeedPollAsync();

        foreach (var preset in new[] { "cloud", "text" })
        {
            using var response = await Client.PostAsJsonAsync($"/api/decks/{seeded.DeckId}/quick-polls", new { slide = seeded.Slide, preset });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, preset);
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("preset: not available yet");
        }
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task OpenResponse_WhenItHasBothOwnersOrNeither_ShouldBeRefused(bool both)
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide);
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.OpenResponses.Add(new OpenResponse
        {
            Id = Guid.NewGuid(),
            DeckId = seeded.DeckId,
            SlideId = both ? seeded.SlideId : null,
            QuickPollId = both ? quick.Id : null,
            Kind = OpenResponseKind.WordCloud,
        });

        var refused = await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());

        refused.InnerException.ShouldBeRefusedBy("CHECK constraint failed: CK_OpenResponses_Owner", DbRefusal.Check("CK_OpenResponses_Owner"));
    }

    [TestCase(QuickPreset.Cloud)]
    [TestCase(QuickPreset.Text)]
    public async Task IsKept_WhenAClosedRoundHasOnlyHiddenEntries_ShouldBeKept(QuickPreset preset)
    {
        var seeded = await SeedPollAsync();
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, preset);
        var empty = await Quick.OpenRoundAsync(quick.Id);
        await Quick.CloseOpenRoundAsync(empty.Id);
        (await IsKeptAsync(seeded.DeckId, quick.Id)).ShouldBeFalse();
        var round = await Quick.OpenRoundAsync(quick.Id);
        await Quick.EntryAsync(round.Id, "guest-1", "Calm", hidden: true);
        (await IsKeptAsync(seeded.DeckId, quick.Id)).ShouldBeFalse();

        await Quick.CloseOpenRoundAsync(round.Id);

        (await IsKeptAsync(seeded.DeckId, quick.Id)).ShouldBeTrue();
    }

    private static HttpRequestMessage AsGuest(HttpMethod method, string url, string guest, object? body = null)
    {
        var request = new HttpRequestMessage(method, url) { Content = body == null ? null : JsonContent.Create(body) };
        request.Headers.Add("Cookie", $"{GuestCookie.NAME}={guest}");
        return request;
    }

    private async Task JoinAsync(Guid sessionId, string guest)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.AudienceJoins.Add(new AudienceJoin { SessionId = sessionId, GuestId = guest, JoinedAt = TimeProvider.System.GetUtcNow() });
        await db.SaveChangesAsync();
    }

    private async Task<OpenQuestionAt?> AtAsync(string deckId, int slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<OpenQuestions>().AtAsync(deckId, slide);
    }

    private async Task<bool> IsKeptAsync(string deckId, Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var rows = scope.ServiceProvider.GetRequiredService<QuickPollRows>();
        return await rows.IsKeptAsync((await rows.FindAsync(deckId, quickId))!);
    }

    private async Task<Guid> ResponseOfAsync(Guid quickId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenResponses.Where(r => r.QuickPollId == quickId).Select(r => r.Id).SingleAsync();
    }

    private async Task<OpenRound> RoundAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().OpenRounds.AsNoTracking().SingleAsync(r => r.Id == roundId);
    }
}
