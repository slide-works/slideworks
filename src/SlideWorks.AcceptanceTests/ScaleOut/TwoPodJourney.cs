using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;
using static Microsoft.Playwright.Assertions;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// The scale-out Feature end to end in a browser: two pods of the real app (TwoPodApp) on one Postgres database, one Redis prefix
// and the Postgres blob store, with nothing sticky between a browser and a pod. The presenter's window is on pod A; the guest,
// the phone and the second look at the deck are on pod B. Every step waits on what a screen shows. A red here that is not the
// test's own comes from a seam under it (live state, the roster, blobs, sign-in): the test is not to be bent around it.
[TestFixture]
[CancelAfter(240_000)]
public class TwoPodJourney : AcceptanceTest
{
    private const string QUESTION = "How big was your last change?";

    // A pushed frame crosses Redis and a second pod; the same wait the repo's other live journeys give a hub push.
    private const float PUSH_TIMEOUT = 15_000;

    private TwoPodApp _pods = null!;

    public override BrowserNewContextOptions ContextOptions() => new()
    {
        BaseURL = _pods.A.BaseUrl,
        ViewportSize = new ViewportSize { Width = 1280, Height = 800 },
    };

    [OneTimeSetUp]
    public async Task StartPods() => _pods = await TwoPodApp.StartAsync();

    [OneTimeTearDown]
    public async Task StopPods()
    {
        if (_pods != null)
        {
            await _pods.DisposeAsync();
        }
    }

    // Criteria: Sam presents on pod A and moves to the poll slide, which opens on arrival; a guest who joined on pod B follows
    // the slide, sees the poll, answers it; the presenter's panel on A counts the answer and the guest's card on B shows it.
    [Test]
    public async Task Presenter_WhenOnInstanceAAndGuestOnInstanceB_ShouldShowSlideAndPollLive()
    {
        var deckId = await SeedDeckAsync("Two pods poll",
        [
            new { layout = "join", slots = new { } },
            new { layout = "poll", slots = new { question = QUESTION, options = new[] { "A few lines", "A few files", "A whole feature" } } },
            new { layout = "quote", slots = new { quote = "Start small.", attribution = "Sam Rivera" } },
        ]);
        await SignInAsTestUserAsync(Page.Context, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Connecting).ToHaveCountAsync(0);
        await Expect(presenter.Count).ToHaveTextAsync("1 / 3");
        await presenter.Live.GoLive.ClickAsync();
        await Expect(presenter.Live.End).ToBeVisibleAsync();
        var joinUrl = await JoinUrlOnPodBAsync(deckId);

        await using var phone = await OpenContextAsync(_pods.B, phone: true);
        var page = await phone.NewPageAsync();
        var guest = await Journeys.Support.Talks.FollowAsync(page, joinUrl);
        var card = new GuestPollCard(page);
        await Expect(guest.Slide).ToHaveAttributeAsync("data-slide", "1", new() { Timeout = PUSH_TIMEOUT });

        await presenter.PressAsync("ArrowRight");

        await Expect(presenter.Count).ToHaveTextAsync("2 / 3");
        await Expect(guest.Slide).ToHaveAttributeAsync("data-slide", "2", new() { Timeout = PUSH_TIMEOUT });
        var panel = new PollPanel(Page);
        await Expect(panel.State).ToHaveTextAsync("Open", new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Question).ToHaveTextAsync(QUESTION, new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.Option(1)).ToBeEnabledAsync(new() { Timeout = PUSH_TIMEOUT });

        await card.Option(1).ClickAsync();

        await Expect(card.Sent).ToBeVisibleAsync();
        await Expect(card.OptionYou(1)).ToBeVisibleAsync();
        await Expect(panel.Answered).ToHaveTextAsync("1 answer", new() { Timeout = PUSH_TIMEOUT });
        await Expect(panel.Count(1)).ToHaveTextAsync("1");
        await Expect(panel.Count(0)).ToHaveTextAsync("0");
        await Expect(card.Answered).ToHaveTextAsync("1 answer so far", new() { Timeout = PUSH_TIMEOUT });
        await Expect(card.OptionPercent(1)).ToHaveTextAsync("100%");
    }

    // Criteria: the owner's phone on pod B picks the talk the laptop is presenting on pod A, and its Next moves the presenter
    // window on A; a jump from the slides sheet moves it again.
    [Test]
    public async Task PhoneRemote_WhenOnInstanceB_ShouldMoveThePresenterOnInstanceA()
    {
        var deckId = await SeedDeckAsync("Two pods remote", Enumerable.Range(1, 4)
            .Select(n => (object)new { layout = "quote", slots = new { quote = $"Slide {n}", attribution = "Sam Rivera" } }).ToList());
        await SignInAsTestUserAsync(Page.Context, TestUser.Sam);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(deckId);
        await presenter.IsLiveAsync();
        await Expect(presenter.Count).ToHaveTextAsync("1 / 4");

        await using var phone = await OpenContextAsync(_pods.B, phone: true);
        await SignInAsTestUserAsync(phone, TestUser.Sam);
        var page = await phone.NewPageAsync();
        var speaker = new SpeakerPage(page);
        await speaker.GotoAsync(deckId);
        await speaker.IsLiveAsync();
        await Expect(speaker.Count).ToHaveTextAsync("1 / 4", new() { Timeout = PUSH_TIMEOUT });

        await speaker.Next.ClickAsync();

        await Expect(presenter.Count).ToHaveTextAsync("2 / 4", new() { Timeout = PUSH_TIMEOUT });
        await Expect(speaker.Count).ToHaveTextAsync("2 / 4");

        await speaker.JumpToAsync(4);

        await Expect(presenter.Count).ToHaveTextAsync("4 / 4", new() { Timeout = PUSH_TIMEOUT });
        await Expect(speaker.Count).ToHaveTextAsync("4 / 4");
    }

    // Criteria: an image an agent uploads to a deck on pod A (bytes into the blob store, row in the database) is drawn on the
    // deck's player served by pod B, and loads there.
    [Test]
    public async Task Image_WhenUploadedOnInstanceA_ShouldLoadOnInstanceB()
    {
        string deckId;
        string imageId;
        await using (var agent = await _pods.A.ConnectAgentAsync(TestUser.Sam))
        {
            var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Two pods image {Guid.NewGuid():N}" });
            deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
            var upload = await AgentSeed.CallAsync(agent, "upload_image", new() { ["deck"] = deckId, ["name"] = "screen.png", ["contentType"] = "image/png" });
            imageId = upload.GetProperty("image").GetString().ShouldNotBeNull();
            var uploadUrl = upload.GetProperty("uploadUrl").GetString().ShouldNotBeNull();
            new Uri(uploadUrl).GetLeftPart(UriPartial.Authority).ShouldBe(_pods.A.BaseUrl, "the bytes go to pod A");
            using var http = new HttpClient();
            using var content = new ByteArrayContent(SampleImage.Png());
            content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            using var put = await http.PutAsync(uploadUrl, content);
            put.StatusCode.ShouldBe(HttpStatusCode.NoContent, await put.Content.ReadAsStringAsync());
            await AgentSeed.CallAsync(agent, "add_slide", new()
            {
                ["deck"] = deckId,
                ["layout"] = "image",
                ["slots"] = new { kicker = "Two pods", headline = "One picture, two pods", image = new { image = imageId, alt = "A screenshot" } },
            });
        }

        await using var other = await OpenContextAsync(_pods.B, phone: false);
        await SignInAsTestUserAsync(other, TestUser.Sam);
        var page = await other.NewPageAsync();
        var player = new PlayerPage(page);
        await player.GotoAsync(deckId);
        await Expect(player.Player).ToBeVisibleAsync();
        await Expect(player.Count).ToHaveTextAsync("1 / 1");
        await Expect(player.Image(1)).ToHaveAttributeAsync("src", new System.Text.RegularExpressions.Regex($"/api/images/{imageId}"));
        await player.ImageLoadedAsync(1);
    }

    // Criteria: the review account signs in with its password on pod A (a real session cookie, no test scheme), and the same
    // browser is signed in as that person on pod B, whose data folder and process are its own: only the shared key ring
    // and database let B read the cookie. Both pods run the Postgres key ring under the one application name, and a key row
    // is in DataProtectionKeys once the cookie exists, so the pass is not the framework's default store.
    [Test]
    public async Task SignIn_WhenOnInstanceA_ShouldStaySignedInOnInstanceB()
    {
        foreach (var pod in new[] { _pods.A, _pods.B })
        {
            pod.Services.GetRequiredService<IOptions<KeyManagementOptions>>().Value.XmlRepository
                .ShouldBeOfType<EntityFrameworkCoreXmlRepository<PostgresAppDbContext>>();
            pod.Services.GetRequiredService<IOptions<DataProtectionOptions>>().Value.ApplicationDiscriminator
                .ShouldBe(AuthSetup.DATA_PROTECTION_APPLICATION);
        }
        AuthSetup.DATA_PROTECTION_APPLICATION.ShouldBe("slideworks");

        await using var context = await OpenContextAsync(_pods.B, phone: false);
        var page = await context.NewPageAsync();
        var onBBefore = await page.APIRequest.GetAsync($"{_pods.B.BaseUrl}/api/me");
        onBBefore.Status.ShouldBe(401, "nobody is signed in on B yet");

        var signedIn = await context.APIRequest.PostAsync($"{_pods.A.BaseUrl}/api/signin/password", new APIRequestContextOptions
        {
            DataObject = new { email = TwoPodApp.REVIEW_EMAIL, password = TwoPodApp.REVIEW_PASSWORD, returnTo = "/decks" },
            Headers = new Dictionary<string, string> { ["Origin"] = _pods.A.BaseUrl },
        });
        signedIn.Status.ShouldBe(200, await signedIn.TextAsync());
        var cookies = await context.CookiesAsync([_pods.B.BaseUrl]);
        cookies.ShouldContain(c => c.Name == "sw-session", "the session cookie is carried to B's origin by the context");
        using (var scope = _pods.B.Services.CreateScope())
        {
            var keys = await scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>().DataProtectionKeys.CountAsync();
            keys.ShouldBeGreaterThan(0, "the key that sealed the cookie is a row in DataProtectionKeys");
        }

        var onB = await page.APIRequest.GetAsync($"{_pods.B.BaseUrl}/api/me");
        onB.Status.ShouldBe(200, await onB.TextAsync());
        JsonDocument.Parse(await onB.TextAsync()).RootElement.GetProperty("email").GetString().ShouldBe(TwoPodApp.REVIEW_EMAIL);

        await page.GotoAsync($"{_pods.B.BaseUrl}{DecksPage.PATH}");
        var decks = new DecksPage(page);
        await Expect(decks.Library).ToBeVisibleAsync();
        await Expect(decks.UserMenu).ToBeVisibleAsync();
        await Expect(page).ToHaveURLAsync($"{_pods.B.BaseUrl}{DecksPage.PATH}");
    }

    // Sam's deck, made over MCP on pod A, with the slides given ({ layout, slots }) in order. Returns its id.
    private async Task<string> SeedDeckAsync(string title, IReadOnlyList<object> slides)
    {
        await using var agent = await _pods.A.ConnectAgentAsync(TestUser.Sam);
        var created = await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"{title} {Guid.NewGuid():N}" });
        var deckId = created.GetProperty("deck").GetString().ShouldNotBeNull();
        foreach (var slide in slides)
        {
            var args = System.Text.Json.Nodes.JsonObject.Create(JsonSerializer.SerializeToElement(slide)).ShouldNotBeNull();
            var arguments = new Dictionary<string, object?> { ["deck"] = deckId };
            foreach (var (key, value) in args)
            {
                arguments[key] = value;
            }
            await AgentSeed.CallAsync(agent, "add_slide", arguments);
        }
        return deckId;
    }

    // The guest's link as pod A gave it (the code on A's join host), pointed at pod B's join host: the same code, another pod.
    private async Task<string> JoinUrlOnPodBAsync(string deckId)
    {
        var read = await Journeys.Support.PollJourney.ReadAsync(Page, $"/api/decks/{deckId}/live", "joinUrl");
        read.Status.ShouldBe(200, read.Body);
        var onA = new Uri(read.Value.ShouldNotBeNull());
        onA.GetLeftPart(UriPartial.Authority).ShouldBe(_pods.A.JoinUrl);
        return _pods.B.JoinUrl + onA.PathAndQuery;
    }

    // A browser context on the pod's origin: a phone's 390 by 844 or a laptop's 1280 by 800. The caller disposes it.
    private Task<IBrowserContext> OpenContextAsync(TwoPodApp.Pod pod, bool phone) => Browser.NewContextAsync(new BrowserNewContextOptions
    {
        BaseURL = pod.BaseUrl,
        ViewportSize = phone ? new ViewportSize { Width = 390, Height = 844 } : new ViewportSize { Width = 1280, Height = 800 },
    });

    // The test scheme's cookie for the person, for every origin on this host (cookies ignore the port).
    private Task SignInAsTestUserAsync(IBrowserContext context, TestUser user) => context.AddCookiesAsync(
    [
        new Microsoft.Playwright.Cookie { Name = TestAuthScheme.COOKIE, Value = user.Email, Url = _pods.A.BaseUrl },
    ]);
}
