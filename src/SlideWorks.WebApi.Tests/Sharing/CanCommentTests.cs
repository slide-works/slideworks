using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// IDeckAccess.CanCommentAsync (SW-2070): the owner, or a named person on the deck's list (read or write) while Sharing
// isn't Private; false for a deck shared only by Link with no named entries, and false for an agent actor. Asked
// directly through the app's IDeckAccess, like CanPresentTests, because the Private-and-named and unknown-deck cases
// never reach a real view (CanViewAsync already refuses them before CanCommentAsync would run).
[TestFixture]
public class CanCommentTests : ApiTestFixture
{
    [Test]
    public async Task CanComment_WhenOwner_ShouldBeTrue()
    {
        var (deck, ownerId) = await OwnDeckAsync();

        (await CanCommentAsync(deck, new Actor(ownerId, TestUser.Sam.Email, ActorKind.Person))).ShouldBeTrue();
    }

    [Test]
    public async Task CanComment_WhenNamedReadViewer_ShouldBeTrue()
    {
        var (deck, _) = await OwnDeckAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        var alex = new Actor(Guid.NewGuid(), TestUser.Alex.Email, ActorKind.Person);

        (await CanCommentAsync(deck, alex)).ShouldBeTrue();
    }

    [TestCase(UserAccess.Pending)]
    [TestCase(UserAccess.Rejected)]
    public async Task CanComment_WhenNamedViewerIsNotApproved_ShouldBeFalse(UserAccess access)
    {
        var (deck, _) = await OwnDeckAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        var alex = new Actor(Guid.NewGuid(), TestUser.Alex.Email, ActorKind.Person, access);

        (await CanCommentAsync(deck, alex)).ShouldBeFalse();
    }

    [Test]
    public async Task CanComment_WhenNamedWriteViewer_ShouldBeTrue()
    {
        var (deck, _) = await OwnDeckAsync();
        (await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } })).EnsureSuccessStatusCode();
        var alex = new Actor(Guid.NewGuid(), TestUser.Alex.Email, ActorKind.Person);

        (await CanCommentAsync(deck, alex)).ShouldBeTrue();
    }

    [Test]
    public async Task CanComment_WhenOnlyTheLinkWithNoNamedEntry_ShouldBeFalse()
    {
        var (deck, _) = await OwnDeckAsync();
        await SharingApi.PutOkAsync(Client, deck, "link");
        var stranger = new Actor(Guid.NewGuid(), TestUser.Mira.Email, ActorKind.Person);

        (await CanCommentAsync(deck, stranger)).ShouldBeFalse();
    }

    [Test]
    public async Task CanComment_WhenSharingIsPrivateEvenForANamedViewer_ShouldBeFalse()
    {
        var (deck, _) = await OwnDeckAsync();
        (await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } })).EnsureSuccessStatusCode();
        (await SharingApi.PutAsync(Client, deck, new { level = "private", people = Array.Empty<object>() })).EnsureSuccessStatusCode();
        var alex = new Actor(Guid.NewGuid(), TestUser.Alex.Email, ActorKind.Person);

        (await CanCommentAsync(deck, alex)).ShouldBeFalse();
    }

    [Test]
    public async Task CanComment_WhenAgentActor_ShouldBeFalse()
    {
        var (deck, ownerId) = await OwnDeckAsync();
        var agent = new Actor(ownerId, TestUser.Sam.Email, ActorKind.Agent);

        (await CanCommentAsync(deck, agent)).ShouldBeFalse();
    }

    [Test]
    public async Task CanComment_WhenUnknownDeck_ShouldBeFalse()
    {
        var (_, ownerId) = await OwnDeckAsync();

        (await CanCommentAsync("nOsUcHdEcK00", new Actor(ownerId, TestUser.Sam.Email, ActorKind.Person))).ShouldBeFalse();
    }

    private async Task<(string Deck, Guid OwnerId)> OwnDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return (await DeckSeed.CreateDeckAsync(agent), agent.PresenterId);
    }

    private async Task<bool> CanCommentAsync(string deck, ICurrentActor actor)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IDeckAccess>().CanCommentAsync(deck, actor);
    }

    // The caller as ICurrentActor describes it: a person or an agent acting for PresenterId.
    private sealed record Actor(Guid? PresenterId, string? Email, ActorKind Kind, UserAccess GivenAccess = UserAccess.Approved) : ICurrentActor
    {
        public bool IsSignedIn => PresenterId != null;

        public string? Name => null;

        public ActorVia Via => Kind == ActorKind.Agent ? ActorVia.Mcp : ActorVia.Web;

        public UserAccess? Access => IsSignedIn ? GivenAccess : null;

        public bool IsAdmin => false;
    }
}
