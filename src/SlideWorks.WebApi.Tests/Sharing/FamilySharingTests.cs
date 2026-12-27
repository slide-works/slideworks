using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Infrastructure.Mail;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Sharing.Email;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Sharing;

// What sharing says and does for a family (SW-1922 C7): what GET /api/decks/{id}/sharing tells the owner about the decks
// inside and about the parent, and what a change on a parent reaches. Decks are put inside through the move route. Sam
// owns the deck unless a test says otherwise.
[TestFixture]
[CancelAfter(120000)]
public class FamilySharingTests : ApiTestFixture
{
    private readonly AdvisoryLockWatch _locks = new();
    private readonly SecondTransactionWatch _second = new();
    private Gate _share = null!;
    private Gate _move = null!;

    protected override Dictionary<string, string?> ExtraConfig
        => new() { [SharingLimits.NEW_PER_HOUR_KEY] = "10000", [SharingLimits.NEW_PER_DAY_KEY] = "10000" };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakeMailSender.AddTo(services);
        services.AddSingleton<IMailSender>(provider => new SignallingMailSender(provider.GetRequiredService<FakeMailSender>()));
        services.ConfigureAppDbContext(options => options.AddInterceptors(_locks, _second));
        // Both scoped, as the app registers them, so they work through the request's own context and transaction.
        var recipients = services.Last(d => d.ServiceType == typeof(IShareRecipients));
        services.Remove(recipients);
        services.AddScoped<IShareRecipients>(provider => new GatedRecipients(
            (IShareRecipients)ActivatorUtilities.CreateInstance(provider, recipients.ImplementationType!), () => _share));
        var sources = services.Last(d => d.ServiceType == typeof(IDeckSources));
        services.Remove(sources);
        services.AddScoped<IDeckSources>(provider => new GatedSources(
            (IDeckSources)ActivatorUtilities.CreateInstance(provider, sources.ImplementationType!), () => _move));
    };

    [SetUp]
    public void NewGates()
    {
        _share = new Gate();
        _move = new Gate();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _share.Release();
        _move.Release();
    }

    [Test]
    public async Task Sharing_WhenTheDeckHoldsDecks_ShouldSayHowMany()
    {
        using var alex = ClientFor(TestUser.Alex);
        var parent = await DeckAsync(Client);
        var own = await DeckAsync(Client);
        var trashed = await DeckAsync(Client);
        var foreign = await DeckAsync(alex);
        var alone = await SharingAsync(Client, parent);
        await ShareAsync(Client, parent, "named", (TestUser.Alex, "write"));
        await PutInsideAsync(Client, own, parent);
        await PutInsideAsync(Client, trashed, parent);
        await PutInsideAsync(alex, foreign, parent);
        await DeleteAsync(Client, trashed);

        var view = await SharingAsync(Client, parent);

        alone.GetProperty("decksInside").GetInt32().ShouldBe(0);
        view.GetProperty("decksInside").GetInt32().ShouldBe(2);
        view.GetProperty("inside").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [TestCase("link", 0)]
    [TestCase("named", 1)]
    public async Task Sharing_WhenInsideASharedParent_ShouldNameTheParentAndItsSharing(string level, int people)
    {
        var parent = await DeckAsync(Client, "Planning series");
        var deck = await DeckAsync(Client);
        await PutInsideAsync(Client, deck, parent);
        var whilePrivate = await SharingAsync(Client, deck);
        await ShareAsync(Client, parent, level, people == 0 ? [] : [(TestUser.Alex, "read")]);

        var view = await SharingAsync(Client, deck);

        whilePrivate.GetProperty("inside").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("decksInside").GetInt32().ShouldBe(0);
        view.GetProperty("level").GetString().ShouldBe("private");
        AssertInside(view, "Planning series", level, people);
    }

    // The parent is Alex's. Sam put a deck in while they could edit it, and Alex then made it Private: it still lets its
    // owner in, and Sam, who can't open it any more, isn't told its title.
    [Test]
    public async Task Sharing_WhenInsideAForeignParent_ShouldNameItOnlyWhileTheOwnerCanOpenIt()
    {
        using var alex = ClientFor(TestUser.Alex);
        var parent = await DeckAsync(alex, "Alex's series");
        var deck = await DeckAsync(Client);
        await ShareAsync(alex, parent, "named", (TestUser.Sam, "write"));
        await PutInsideAsync(Client, deck, parent);
        var open = await SharingAsync(Client, deck);

        await ShareAsync(alex, parent, "private", (TestUser.Sam, "write"));
        using var response = await Client.GetAsync($"/api/decks/{deck}/sharing");
        var body = await response.Content.ReadAsStringAsync();

        // Sam owns the deck, so Alex is the one person the parent adds; Sam is never counted on their own deck.
        AssertInside(open, "Alex's series", "named", 1);
        AssertInside(JsonDocument.Parse(body).RootElement, null, "named", 1);
        body.ShouldNotContain("series");
        body.ShouldNotContain(parent);
    }

    [Test]
    public async Task SetSharing_WhenAgentSharesADeck_ShouldAnswerWhatTheFamilyAdds()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var parent = await DeckAsync(Client, "Planning series");
        var deck = await DeckAsync(Client);
        await PutInsideAsync(Client, deck, parent);

        var (parentError, onParent) = await agent.CallToolAsync("set_sharing", new { deck = parent, level = "link" });
        var (insideError, onInside) = await agent.CallToolAsync("set_sharing", new { deck, level = "private" });

        parentError.ShouldBeFalse(onParent.ToString());
        insideError.ShouldBeFalse(onInside.ToString());
        onParent.GetProperty("decksInside").GetInt32().ShouldBe(1);
        AssertInside(onInside, "Planning series", "link", 0);
    }

    [Test]
    public async Task SetSharing_WhenAParentIsShared_ShouldTellTheDecksInsideToReRead()
    {
        using var alex = ClientFor(TestUser.Alex);
        var parent = await DeckAsync(Client);
        var own = await DeckAsync(Client);
        var trashed = await DeckAsync(Client);
        var outside = await DeckAsync(Client);
        var foreign = await DeckAsync(alex);
        await ShareAsync(Client, parent, "named", (TestUser.Alex, "write"));
        await PutInsideAsync(Client, own, parent);
        await PutInsideAsync(Client, trashed, parent);
        await PutInsideAsync(alex, foreign, parent);
        await DeleteAsync(Client, trashed);
        using var onParent = Watch(parent);
        using var onOwn = Watch(own);
        using var onForeign = Watch(foreign);
        using var onTrashed = Watch(trashed);
        using var onOutside = Watch(outside);

        await ShareAsync(Client, parent, "link", (TestUser.Alex, "write"));

        (await onParent.BeforeMarkerAsync()).ShouldBe([new DeckChanged(parent)]);
        (await onOwn.BeforeMarkerAsync()).ShouldBe([new DeckChanged(own)]);
        (await onForeign.BeforeMarkerAsync()).ShouldBe([new DeckChanged(foreign)]);
        (await onTrashed.BeforeMarkerAsync()).ShouldBeEmpty();
        (await onOutside.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task SetSharing_WhenTheChangeIsRefusedOrChangesNothing_ShouldTellNobody()
    {
        using var alex = ClientFor(TestUser.Alex);
        var parent = await DeckAsync(Client);
        var deck = await DeckAsync(Client);
        await PutInsideAsync(Client, deck, parent);
        using var onParent = Watch(parent);
        using var onDeck = Watch(deck);

        using var notTheirs = await SharingApi.PutAsync(alex, parent, new { level = "link", viewers = Array.Empty<string>() });
        using var badEmail = await SharingApi.PutAsync(Client, parent, new { level = "named", viewers = new[] { "nobody" } });
        using var noChange = await SharingApi.PutAsync(Client, parent, new { level = "private", viewers = Array.Empty<string>() });

        notTheirs.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        badEmail.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        noChange.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await onParent.BeforeMarkerAsync()).ShouldBeEmpty();
        (await onDeck.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task SetSharing_WhenAParentIsShared_ShouldEmailAboutTheParentOnly()
    {
        var recipient = $"r-{Guid.NewGuid():N}@recipient.example";
        var barrier = $"r-{Guid.NewGuid():N}@recipient.example";
        var parent = await DeckAsync(Client, "The whole series");
        var deck = await DeckAsync(Client, "A session inside");
        var later = await DeckAsync(Client);
        await PutInsideAsync(Client, deck, parent);

        await SharingApi.PutOkAsync(Client, parent, "named", recipient);
        // The queue is first in, first out, so once this one has arrived every earlier notice has been sent.
        await SharingApi.PutOkAsync(Client, later, "named", barrier);
        var sender = (SignallingMailSender)Factory.Services.GetRequiredService<IMailSender>();
        var mail = Factory.Services.GetRequiredService<FakeMailSender>();
        await sender.WaitUntilAsync(() => mail.SentTo(barrier).Count >= 1, TimeSpan.FromSeconds(20));

        var sent = mail.SentTo(recipient).ShouldHaveSingleItem();
        sent.Text.ShouldContain("The whole series");
        sent.Text.ShouldNotContain("A session inside");
        sent.Text.ShouldNotContain(deck);
    }

    [Test]
    public async Task SetSharing_WhenAParentGoesPrivate_ShouldShutOutWhoeverCameThroughIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var parent = await DeckAsync(Client);
        var deck = await DeckAsync(Client);
        var image = await ImageSeed.UploadAsync(agent, Factory, deck, ImageSeed.Bytes("image/png"));
        await PutInsideAsync(Client, deck, parent);
        using var alex = ClientFor(TestUser.Alex);
        using var anonymous = ClientFor(TestUser.Anonymous);
        await ShareAsync(Client, parent, "link", (TestUser.Alex, "read"));
        using var cached = await alex.GetAsync($"/api/images/{image}");
        cached.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await StatusAsync(alex, deck)).ShouldBe(HttpStatusCode.OK);
        (await StatusAsync(anonymous, deck)).ShouldBe(HttpStatusCode.OK);
        await using (var before = await HubReceiver.StartAsync(Factory, TestUser.Alex))
        {
            await Should.NotThrowAsync(() => before.Connection.InvokeAsync("JoinDeck", deck));
        }

        await ShareAsync(Client, parent, "private", (TestUser.Alex, "read"));
        using var revalidation = new HttpRequestMessage(HttpMethod.Get, $"/api/images/{image}");
        revalidation.Headers.IfNoneMatch.Add(cached.Headers.ETag!);
        using var again = await alex.SendAsync(revalidation);
        await using var hub = await HubReceiver.StartAsync(Factory, TestUser.Alex);
        var refusal = await Should.ThrowAsync<HubException>(() => hub.Connection.InvokeAsync("JoinDeck", deck));

        (await StatusAsync(alex, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await StatusAsync(anonymous, deck)).ShouldBe(HttpStatusCode.NotFound);
        again.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        refusal.Message.ShouldContain(DeckHub.DECK_NOT_FOUND, Case.Sensitive);
    }

    // The sharing change is held inside its transaction, holding the parent's lock, so the take-out waits for it: the deck
    // is still inside when the decks inside are listed, and hears of the change and of its move.
    [Test]
    public async Task SetSharing_WhenADeckIsTakenOutWhileTheChangeIsOut_ShouldStillTellIt()
    {
        var (parent, deck) = await FamilyAsync();
        using var other = ClientFor(TestUser.Sam);
        using var onParent = Watch(parent);
        using var onDeck = Watch(deck);
        _locks.Watch($"deck:{parent}");
        _second.Reset();
        _share.Arm(parent);

        var sharing = SharingApi.PutAsync(Client, parent, new { level = "link", viewers = Array.Empty<string>() });
        await _share.EnteredAsync();
        var takingOut = MoveDeckTests.MoveAsync(other, deck, null, null, parent);
        await Bounded.AwaitAsync(Task.WhenAny(takingOut, TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted), "the take-out to queue or finish");
        var tookOutFirst = takingOut.IsCompleted;
        _share.Release();
        using var shared = await sharing;
        using var moved = await takingOut;

        tookOutFirst.ShouldBeFalse();
        shared.StatusCode.ShouldBe(HttpStatusCode.OK, await shared.Content.ReadAsStringAsync());
        moved.StatusCode.ShouldBe(HttpStatusCode.OK, await moved.Content.ReadAsStringAsync());
        (await onDeck.BeforeMarkerAsync()).ShouldBe([new DeckChanged(deck), new DeckChanged(deck)]);
        (await onParent.BeforeMarkerAsync()).ShouldBe([new DeckChanged(parent), new DeckChanged(parent)]);
    }

    // The other order: the take-out holds the lock first, so the sharing change no longer finds the deck inside.
    [Test]
    public async Task SetSharing_WhenADeckIsBeingTakenOut_ShouldWaitAndLeaveItAlone()
    {
        var (parent, deck) = await FamilyAsync();
        using var other = ClientFor(TestUser.Sam);
        using var onParent = Watch(parent);
        using var onDeck = Watch(deck);
        _locks.Watch($"deck:{parent}");
        _second.Reset();
        _move.Arm(deck);

        var takingOut = MoveDeckTests.MoveAsync(other, deck, null, null, parent);
        await _move.EnteredAsync();
        var sharing = SharingApi.PutAsync(Client, parent, new { level = "link", viewers = Array.Empty<string>() });
        await Bounded.AwaitAsync(Task.WhenAny(sharing, TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted), "the sharing change to queue or finish");
        var sharedFirst = sharing.IsCompleted;
        _move.Release();
        using var moved = await takingOut;
        using var shared = await sharing;

        sharedFirst.ShouldBeFalse();
        moved.StatusCode.ShouldBe(HttpStatusCode.OK, await moved.Content.ReadAsStringAsync());
        shared.StatusCode.ShouldBe(HttpStatusCode.OK, await shared.Content.ReadAsStringAsync());
        (await onDeck.BeforeMarkerAsync()).ShouldBe([new DeckChanged(deck)]);
        (await onParent.BeforeMarkerAsync()).ShouldBe([new DeckChanged(parent), new DeckChanged(parent)]);
        (await shared.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("decksInside").GetInt32().ShouldBe(0);
    }

    private async Task<(string Parent, string Deck)> FamilyAsync()
    {
        var parent = await DeckAsync(Client);
        var deck = await DeckAsync(Client);
        await PutInsideAsync(Client, deck, parent);
        return (parent, deck);
    }

    private static Task<string> DeckAsync(HttpClient owner, string title = "Ship smaller")
        => SharingApi.CreateDeckAsync(owner, title);

    private static Task ShareAsync(HttpClient owner, string deck, string level, params (TestUser Person, string Access)[] people)
        => MoveDeckTests.ShareAsync(owner, deck, level, people);

    private static async Task PutInsideAsync(HttpClient owner, string deck, string parent)
    {
        using var response = await MoveDeckTests.MoveAsync(owner, deck, parent, null, null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static async Task DeleteAsync(HttpClient owner, string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}") { Content = JsonContent.Create(new { confirmed = true }) };
        using var response = await owner.SendAsync(request);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> SharingAsync(HttpClient owner, string deck)
        => await owner.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/sharing");

    private static async Task<HttpStatusCode> StatusAsync(HttpClient client, string deck)
    {
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }

    private DeckEventsUntilMarker Watch(string deck)
        => DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

    private static void AssertInside(JsonElement view, string? title, string level, int people)
    {
        var inside = view.GetProperty("inside");
        inside.GetProperty("title").GetString().ShouldBe(title);
        var sharing = inside.GetProperty("sharing");
        sharing.GetProperty("level").GetString().ShouldBe(level);
        sharing.GetProperty("viewerCount").GetInt32().ShouldBe(people);
        sharing.GetProperty("teamCount").GetInt32().ShouldBe(0);
    }

    // Holds a sharing change inside its transaction, after its writes and before the decks inside are listed.
    private sealed class GatedRecipients(IShareRecipients inner, Func<Gate> gate) : IShareRecipients
    {
        public async Task RecordAsync(Guid sharerId, string itemId, IReadOnlyList<string> emails)
        {
            await gate().PassAsync(itemId);
            await inner.RecordAsync(sharerId, itemId, emails);
        }

        public Task<IReadOnlyList<RecentRecipient>> DistinctSinceAsync(Guid sharerId, DateTimeOffset since)
            => inner.DistinctSinceAsync(sharerId, since);
    }

    // Holds a move where it reads who the deck is open to before its write: after its locks.
    private sealed class GatedSources(IDeckSources inner, Func<Gate> gate) : IDeckSources
    {
        public IQueryable<Deck> Of(string deckId) => inner.Of(deckId);

        public Task<bool> IsOpenByLinkAsync(string deckId) => inner.IsOpenByLinkAsync(deckId);

        public Task<bool> AnyOpenToAsync(IQueryable<Deck> among, string? email) => inner.AnyOpenToAsync(among, email);

        public async Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds)
        {
            foreach (var id in deckIds)
            {
                await gate().PassAsync(id);
            }
            return await inner.ReachAsync(deckIds);
        }

        public Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email) => inner.NamedToAsync(email);

        public Task<bool> IsNamedToAsync(string deckId, string email) => inner.IsNamedToAsync(deckId, email);

        public Task<bool> IsInLibraryAsync(string deckId, Guid userId, string? email) => inner.IsInLibraryAsync(deckId, userId, email);

        public Task<DeckReach?> ThroughParentAsync(string deckId) => inner.ThroughParentAsync(deckId);
    }
}
