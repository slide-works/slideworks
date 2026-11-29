using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// POST /api/decks/{id}/speaker-view (L7): a speaker token for that deck, in the URL's fragment. The render API then
// serves that one deck to it and nothing else.
[TestFixture]
public class SpeakerViewTests : ApiTestFixture
{
    [Test]
    public async Task SpeakerView_WhenCanPresent_ShouldIssueSpeakerTokenInFragment()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        using var response = await Client.PostAsync($"/api/decks/{deck}/speaker-view", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var url = new Uri(body.GetProperty("url").GetString()!);
        url.AbsolutePath.ShouldBe($"/render/{deck}/speaker");
        url.Query.ShouldBeEmpty();
        url.Fragment.ShouldStartWith("#token=");
        Tokens.Validate(url.Fragment["#token=".Length..], deck, RenderPurpose.Speaker).ShouldBeTrue();
        body.GetProperty("expiresInSeconds").GetInt32().ShouldBe(900);
    }

    [Test]
    public async Task SpeakerView_WhenCannotPresent_ShouldAnswer404()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        using var stranger = ClientFor(TestUser.NewApproved());

        using var response = await stranger.PostAsync($"/api/decks/{deck}/speaker-view", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task RenderSession_WhenSpeakerToken_ShouldServeThatDeckOnly()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var other = await SharingApi.CreateDeckAsync(Client, "Another deck");
        var token = Tokens.Issue(deck, RenderPurpose.Speaker);
        using var anonymous = ClientFor(TestUser.Anonymous);

        (await GetAsync(anonymous, $"/api/render/{deck}", token)).ShouldBe(HttpStatusCode.OK);
        (await PostSessionAsync(anonymous, deck, token)).ShouldBe(HttpStatusCode.NoContent);
        (await GetAsync(anonymous, $"/api/render/{other}", token)).ShouldBe(HttpStatusCode.NotFound);
        (await PostSessionAsync(anonymous, other, token)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task RenderApi_WhenSpeakerTokenUsedForAnotherPurpose_ShouldAnswer404()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var token = Tokens.Issue(deck, RenderPurpose.Speaker);
        using var anonymous = ClientFor(TestUser.Anonymous);

        (await GetAsync(anonymous, $"/api/render/{deck}/card", token)).ShouldBe(HttpStatusCode.NotFound);
        (await GetAsync(anonymous, $"/api/render/{deck}/print", token)).ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(RenderPurpose.Card)]
    [TestCase(RenderPurpose.Print)]
    public async Task RenderSession_WhenTokenIsForAnotherPurpose_ShouldNotOpenTheSpeakerView(RenderPurpose purpose)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        using var anonymous = ClientFor(TestUser.Anonymous);

        (await GetAsync(anonymous, $"/api/render/{deck}", Tokens.Issue(deck, purpose))).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task RenderSession_WhenSpeakerTokenExpired_ShouldAnswer404()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var token = Tokens.Issue(deck, RenderPurpose.Speaker);
        Clock.Advance(RenderTokens.LifetimeOf(RenderPurpose.Speaker) + TimeSpan.FromSeconds(1));
        using var anonymous = ClientFor(TestUser.Anonymous);

        (await GetAsync(anonymous, $"/api/render/{deck}", token)).ShouldBe(HttpStatusCode.NotFound);
        (await PostSessionAsync(anonymous, deck, token)).ShouldBe(HttpStatusCode.NotFound);
    }

    private IRenderTokens Tokens => Factory.Services.GetRequiredService<IRenderTokens>();

    private static async Task<HttpStatusCode> GetAsync(HttpClient client, string path, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add(RenderSessions.HEADER, token);
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    private static async Task<HttpStatusCode> PostSessionAsync(HttpClient client, string deck, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/render/{deck}/session");
        request.Headers.Add(RenderSessions.HEADER, token);
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }
}
