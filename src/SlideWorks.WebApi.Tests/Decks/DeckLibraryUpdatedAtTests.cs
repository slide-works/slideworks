using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// C3: a library row's updatedAt is the deck's UpdatedAt in UTC, on the caller's own rows and on shared ones. The page
// orders a family that mixes both by it, comparing it as text.
[TestFixture]
public class DeckLibraryUpdatedAtTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenADeckChanged_ShouldGiveItsUpdatedAtOnOwnAndSharedRows()
    {
        using var alex = ClientFor(TestUser.Alex);
        var createdAt = Clock.GetUtcNow();
        var deck = await SharingApi.CreateDeckAsync(Client);
        Clock.Advance(TimeSpan.FromHours(1));

        (await UpdatedAtAsync(Client, "decks", deck)).ShouldBe(createdAt);

        // A sharing change stamps the deck.
        var sharedAt = Clock.GetUtcNow();
        using var sharing = await SharingApi.PutAsync(Client, deck, new { level = "named", viewers = new[] { TestUser.Alex.Email } });
        sharing.EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromHours(1));

        (await UpdatedAtAsync(Client, "decks", deck)).ShouldBe(sharedAt);
        (await UpdatedAtAsync(alex, "sharedWithMe", deck)).ShouldBe(sharedAt);
    }

    private static async Task<DateTimeOffset> UpdatedAtAsync(HttpClient client, string list, string deck)
    {
        var library = await client.GetFromJsonAsync<JsonElement>("/api/decks");
        var row = library.GetProperty(list).EnumerateArray().Single(r => r.GetProperty("id").GetString() == deck);
        row.GetProperty("updatedAt").GetString().ShouldNotBeNull().ShouldEndWith("+00:00", Case.Sensitive);
        return row.GetProperty("updatedAt").GetDateTimeOffset();
    }
}
