using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

// Deleting a parent (SW-1922 C6). Every test names new people; decks are put inside by row (FamilySeed).
[TestFixture]
[CancelAfter(60000)]
public class DeleteFamilyTests : ApiTestFixture
{
    private readonly FailingDelete _failing = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => services.ConfigureAppDbContext(options => options.AddInterceptors(_failing));

    [Test]
    public async Task Delete_WhenTheDeckHoldsDecks_ShouldMoveThemAllToTrash()
    {
        var sam = TestUser.NewApproved();
        var alex = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var viewer = ClientFor(alex);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        await SharingApi.PutOkAsync(owner, parent, "link", alex.Email);
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var second = await InsideAsync(Factory, owner, parent, "Part two");
        foreach (var deck in new[] { parent, first, second })
        {
            (await PlayAsync(viewer, deck)).ShouldBe(HttpStatusCode.OK);
        }
        using var firstEvents = Listen(Factory, first);
        using var secondEvents = Listen(Factory, second);

        using var response = await DeleteAsync(owner, parent, first, second);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        foreach (var deck in new[] { parent, first, second })
        {
            (await PlayAsync(owner, deck)).ShouldBe(HttpStatusCode.NotFound);
            (await PlayAsync(viewer, deck)).ShouldBe(HttpStatusCode.NotFound);
            (await PlayAsync(anonymous, deck)).ShouldBe(HttpStatusCode.NotFound);
        }
        (await firstEvents.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(first);
        (await secondEvents.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(second);
        var rows = await RowsAsync(Factory, parent, first, second);
        rows[parent].DeletedWithId.ShouldBeNull();
        foreach (var deck in new[] { first, second })
        {
            rows[deck].ParentId.ShouldBe(parent);
            rows[deck].DeletedWithId.ShouldBe(parent);
            rows[deck].DeletedAt.ShouldBe(rows[parent].DeletedAt);
        }
    }

    [TestCase("missing", 2)]
    [TestCase("empty", 2)]
    [TestCase("one short", 2)]
    [TestCase("one extra", 2)]
    [TestCase("one swapped", 2)]
    public async Task Delete_WhenTheListIsMissingOrDifferent_ShouldRefuseAndSayHowMany(string shown, int count)
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var second = await InsideAsync(Factory, owner, parent, "Part two");
        var outside = await SharingApi.CreateDeckAsync(owner, "Elsewhere");
        string[]? inside = shown switch
        {
            "missing" => null,
            "empty" => [],
            "one short" => [first],
            "one extra" => [first, second, outside],
            _ => [first, outside],
        };

        using var response = await DeleteAsync(owner, parent, inside);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("error").GetString().ShouldBe("decksInsideChanged");
        body.GetProperty("message").GetString().ShouldBe($"This deck holds {count} decks, and they go to Trash with it. Look at the list and confirm again.");
        (await RowsAsync(Factory, parent, first, second, outside)).Values.ShouldAllBe(d => d.DeletedAt == null && d.Revision == 0);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Delete_WhenSomeoneElsesDeckHoldsDecks_ShouldAnswerNotFoundWithoutACount(bool theirDeckIsInside)
    {
        var sam = TestUser.NewApproved();
        var alex = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(alex);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, alex);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        await SharingApi.PutOkAsync(owner, parent, "link");
        var inside = theirDeckIsInside
            ? await InsideAsync(Factory, other, parent, "Alex's part")
            : await InsideAsync(Factory, owner, parent, "Sam's part");

        foreach (var shown in new[] { null, new[] { inside } })
        {
            using var response = await DeleteAsync(other, parent, shown);

            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
            var tool = await CallAsync(agent, "delete_deck", new { deck = parent, confirmed = true, inside = shown });
            McpWire.TextOf(tool).ShouldBe("Deck not found");
        }
        var rows = await RowsAsync(Factory, parent, inside);
        rows.Values.ShouldAllBe(d => d.DeletedAt == null && d.Revision == 0);
        rows[inside].ParentId.ShouldBe(parent);
    }

    [Test]
    public async Task Delete_WhenTheLastDeckInsideWasTakenOut_ShouldRefuseAndThenDeleteItAlone()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        await FamilySeed.TakeOutAsync(Factory, inside);

        using var refused = await DeleteAsync(owner, parent, inside);
        using var deleted = await DeleteAsync(owner, parent);

        refused.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString()
            .ShouldBe("None of your decks are inside this one any more. Look again and confirm.");
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await RowsAsync(Factory, inside))[inside].DeletedAt.ShouldBeNull();
    }

    [Test]
    public async Task Delete_WhenSomeoneElsesDeckIsInside_ShouldTakeItOutAndLeaveItLive()
    {
        var sam = TestUser.NewApproved();
        var alex = TestUser.NewApproved();
        var mira = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(alex);
        using var reader = ClientFor(mira);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var second = await InsideAsync(Factory, owner, parent, "Part two");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");
        await SharingApi.PutOkAsync(other, theirs, "named", mira.Email);
        var activity = (await DeckSeed.ActivityAsync(other, theirs)).Count;
        var before = (await RowsAsync(Factory, theirs))[theirs];
        using var events = Listen(Factory, theirs);

        // Only the owner's own decks are confirmed.
        using var response = await DeleteAsync(owner, parent, first, second);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(theirs);
        var after = (await RowsAsync(Factory, theirs))[theirs];
        after.DeletedAt.ShouldBeNull();
        after.DeletedWithId.ShouldBeNull();
        after.ParentId.ShouldBeNull();
        after.Sharing.ShouldBe(before.Sharing);
        after.Revision.ShouldBe(before.Revision);
        after.UpdatedAt.ShouldBe(before.UpdatedAt);
        (await PlayAsync(other, theirs)).ShouldBe(HttpStatusCode.OK);
        (await PlayAsync(reader, theirs)).ShouldBe(HttpStatusCode.OK);
        (await PlayAsync(owner, theirs)).ShouldBe(HttpStatusCode.NotFound);
        (await DeckSeed.ActivityAsync(other, theirs)).Count.ShouldBe(activity);
        var mine = await RowsAsync(Factory, first, second);
        mine.Values.ShouldAllBe(d => d.DeletedAt != null && d.ParentId == parent);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Delete_WhenADeckInsideIsBeingPresented_ShouldDeleteNothingAndNameIt(bool audience)
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var quiet = await InsideAsync(Factory, owner, parent, "Part one");
        var live = await InsideAsync(Factory, owner, parent, "Part two");
        await using var presentation = await PresentationStates.ConnectAsync(Factory, sam);
        if (audience)
        {
            using var started = await owner.PostAsync($"/api/decks/{live}/live", null);
            started.EnsureSuccessStatusCode();
        }
        else
        {
            await presentation.JoinAsync(live, "family-refusal");
        }

        using var response = await DeleteAsync(owner, parent, quiet, live);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString()
            .ShouldBe("\"Part two\" is being presented. End its live session and close the presentation before deleting.");
        (await RowsAsync(Factory, parent, quiet, live)).Values.ShouldAllBe(d => d.DeletedAt == null && d.DeletedWithId == null);
    }

    [Test]
    public async Task Delete_WhenSomeoneElsesDeckInsideIsBeingPresented_ShouldStillDelete()
    {
        var alex = TestUser.NewApproved();
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(alex);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");
        await using var presentation = await PresentationStates.ConnectAsync(Factory, alex);
        await presentation.JoinAsync(theirs, "their-presentation");

        using var response = await DeleteAsync(owner, parent);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, theirs))[theirs].DeletedAt.ShouldBeNull();
    }

    [Test]
    public async Task Delete_WhenADeckInsideIsDeletedAlone_ShouldKeepItsParentAndTellTheParent()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var events = Listen(Factory, parent);

        using var response = await DeleteAsync(owner, inside);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(parent);
        var row = (await RowsAsync(Factory, inside))[inside];
        row.ParentId.ShouldBe(parent);
        row.DeletedWithId.ShouldBeNull();
    }

    [Test]
    public async Task Delete_WhenOneRowFails_ShouldLeaveTheWholeFamilyLive()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        var second = await InsideAsync(Factory, owner, parent, "Part two");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");
        _failing.DeckId = second;

        try
        {
            using var response = await DeleteAsync(owner, parent, first, second);
            response.IsSuccessStatusCode.ShouldBeFalse();
        }
        catch (InvalidOperationException error)
        {
            // The test server hands an unhandled exception to the client instead of answering 500.
            error.Message.ShouldBe(FailingDelete.MESSAGE);
        }

        _failing.Failures.ShouldBe(1);
        var rows = await RowsAsync(Factory, parent, first, second, theirs);
        rows.Values.ShouldAllBe(d => d.DeletedAt == null && d.DeletedWithId == null && d.Revision == 0);
        rows[theirs].ParentId.ShouldBe(parent);
    }

    [Test]
    public async Task DeleteDeck_WhenAnAgentDeletesAParent_ShouldAnswerHowManyWentWithIt()
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(TestUser.NewApproved());
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var first = await InsideAsync(Factory, owner, parent, "Part one");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var second = await InsideAsync(Factory, owner, parent, "Part two");
        await InsideAsync(Factory, other, parent, "Alex's part");

        var refused = await CallAsync(agent, "delete_deck", new { deck = parent, confirmed = true });
        var deleted = await CallAsync(agent, "delete_deck", new { deck = parent, confirmed = true, inside = new[] { first, second } });

        refused.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(refused).ShouldBe(
            "This deck holds 2 decks, and they go to Trash with it. Look at the list and confirm again. "
            + $"Inside now: {second} \"Part two\", {first} \"Part one\"");
        deleted.GetProperty("structuredContent").GetRawText().ShouldBe("""{"deleted":true,"decks_inside":2,"decks_moved_out":1}""");
        (await RowsAsync(Factory, parent, first, second)).Values.ShouldAllBe(d => d.DeletedAt != null);
    }

    public static async Task<string> InsideAsync(
        Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> factory, HttpClient owner, string parent, string title)
    {
        var deck = await SharingApi.CreateDeckAsync(owner, title);
        await FamilySeed.PutInsideAsync(factory, deck, parent);
        return deck;
    }

    public static async Task<HttpResponseMessage> DeleteAsync(HttpClient client, string deck, params string[]? inside)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true, inside }),
        };
        return await client.SendAsync(request);
    }

    public static async Task<HttpStatusCode> PlayAsync(HttpClient client, string deck)
    {
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }

    public static DeckEventsUntilMarker Listen(Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> factory, string deck)
        => DeckEventsUntilMarker.Subscribe(factory.Services.GetRequiredService<IDeckEvents>(), deck);

    // The stored rows, deleted ones too: a deck taken out of a parent shows its owner nothing else to read yet.
    public static async Task<Dictionary<string, Deck>> RowsAsync(
        Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> factory, params string[] decks)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var rows = await db.Decks.IgnoreQueryFilters().AsNoTracking().Where(d => decks.Contains(d.Id)).ToDictionaryAsync(d => d.Id);
        rows.Count.ShouldBe(decks.Length);
        return rows;
    }

    private Task<JsonElement> CallAsync(McpTestClient agent, string tool, object arguments)
        => McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, JsonSerializer.Serialize(arguments, JsonSerializerOptions.Web));

    // Fails the save that would delete one deck, after the decks before it were already written.
    private sealed class FailingDelete : SaveChangesInterceptor
    {
        public const string MESSAGE = "This row fails on purpose.";

        public string? DeckId { get; set; }

        public int Failures { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<Deck>().Any(e => e.State == EntityState.Modified && e.Entity.Id == DeckId && e.Entity.DeletedAt != null))
            {
                Failures++;
                throw new InvalidOperationException(MESSAGE);
            }
            return ValueTask.FromResult(result);
        }
    }
}
