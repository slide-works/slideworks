using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Deck writes as two pods make them (C6, lock deck:<deck id>): every transaction that changes a deck or its revision takes the
// lock first, so a write on pod B never works from a read taken before pod A's write committed. Hosts A and B share a database
// (TwoInstances). Pod A's write is held after it has read the deck; it is let go once the database shows B either read the deck
// as well (no lock: both read the same revision) or queued on deck:<id> (GuardedReadRendezvous).
[TestFixture]
[NeedsRedis]
[CancelAfter(120000)]
public class DeckWritesAcrossInstancesTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task SetParts_WhenALookChangeRacesIt_ShouldKeepBothChangesAndBumpTheRevisionTwice()
    {
        var rendezvous = new GuardedReadRendezvous(IsDeckRead);
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));
        await using var onA = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        await using var onB = await McpTestClient.ConnectAsAsync(pods.B.Factory, TestUser.Sam);
        var deckId = await DeckSeed.CreateDeckAsync(onA, parts: ["One", "Two"]);
        var before = await RevisionAsync(pods, deckId);
        rendezvous.Arm(ConnectionString(pods), $"deck:{deckId}");

        var parts = SlideCalls.OkAsync(onA, "set_parts", new { deck = deckId, parts = new[] { "Uno", "Dos", "Tres" } });
        await rendezvous.HeldAsync();
        var look = SlideCalls.OkAsync(onB, "set_look", new { deck = deckId, draft = true });
        await Task.WhenAll(parts, look);

        (await RevisionAsync(pods, deckId)).ShouldBe(before + 2);
        var got = await SlideCalls.OkAsync(onA, "get_deck", new { deck = deckId });
        got.GetProperty("parts").GetArrayLength().ShouldBe(3);
        got.GetProperty("look").GetProperty("draft").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task AddSlides_WhenALookChangeToAnotherTemplateRacesIt_ShouldJudgeTheSlidesAgainstTheNewTemplate()
    {
        var withQuote = new TemplateCatalogue().All.First(t => t.Allows("quote"));
        var withoutQuote = new TemplateCatalogue().All.First(t => !t.Allows("quote"));
        var rendezvous = new GuardedReadRendezvous(IsDeckRead);
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));
        await using var onA = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        await using var onB = await McpTestClient.ConnectAsAsync(pods.B.Factory, TestUser.Sam);
        var deckId = (await SlideCalls.OkAsync(onA, "create_deck", new { title = "Ship smaller", template = withQuote.Name })).GetProperty("deck").GetString()!;
        rendezvous.Arm(ConnectionString(pods), $"deck:{deckId}");

        var look = SlideCalls.OkAsync(onA, "set_look", new { deck = deckId, template = withoutQuote.Name });
        await rendezvous.HeldAsync();
        var added = SlideCalls.OkAsync(onB, "add_slides", new
        {
            deck = deckId,
            slides = new object[] { new { layout = "quote", slots = new { quote = "Yes", attribution = "Sam" } } },
        });
        await Task.WhenAll(look, added);

        var warnings = (await added).GetProperty("slides")[0].GetProperty("warnings").EnumerateArray().Select(w => w.GetString());
        warnings.ShouldBe([$"Slide 1: layout 'quote' is not in the '{withoutQuote.Name}' template"]);
    }

    private static bool IsDeckRead(string sql) => sql.Contains("FROM \"Decks\"", StringComparison.Ordinal);

    private static string ConnectionString(TwoInstances pods)
    {
        using var scope = pods.A.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetConnectionString()!;
    }

    private static async Task<long> RevisionAsync(TwoInstances pods, string deckId)
    {
        using var scope = pods.A.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Revision).SingleAsync();
    }
}
