using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// "Update my decks" as two pods meet it (C6, lock deck:<deck id>): pod A locks the decks it read as candidates and updates only
// those. A deck that becomes eligible on pod B after A's candidate read (here: it is put on the template at version 1) has no
// lock of A's, so A leaves it alone, and the next call moves it.
[TestFixture]
[NeedsRedis]
[CancelAfter(120000)]
public class UpdateMyDecksAcrossInstancesTests
{
    private const string MANIFEST = """{"name":"Northwind"}""";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
    private readonly BeforeReadAction _beforeRead = new("Decks", "\"Template\" = ");

    [Test]
    public async Task Update_WhenADeckBecomesEligibleAfterTheCandidateRead_ShouldLeaveItForTheNextCall()
    {
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(_beforeRead)));
        using var onA = pods.A.ClientFor(TestUser.Sam);
        using var onB = pods.B.ClientFor(TestUser.Sam);
        var template = await TemplateRowSeed.PublishedAsync(pods.A.Factory, TestUser.Sam, MANIFEST);
        await AddVersionAsync(pods, template, 2);
        var candidate = await DeckOnAsync(pods, onA, template, 1);
        var entrant = await DeckOnAsync(pods, onB, null, null);
        var before = await RevisionAsync(pods, entrant);

        // The next two reads of Decks by template are the candidate read and the read of the locked decks: the entrant arrives between them.
        _beforeRead.Arm(() => PutOnAsync(pods, entrant, template, 1), skip: 1);
        var first = await RunAsync(onA, template);

        first.ShouldBe(1);
        (await RowAsync(pods, candidate)).TemplateVersion.ShouldBe(2);
        (await RowAsync(pods, entrant)).TemplateVersion.ShouldBe(1);
        (await RevisionAsync(pods, entrant)).ShouldBe(before);

        (await RunAsync(onA, template)).ShouldBe(1);
        (await RowAsync(pods, entrant)).TemplateVersion.ShouldBe(2);
        (await RevisionAsync(pods, entrant)).ShouldBe(before + 1);
    }

    private static async Task AddVersionAsync(TwoInstances pods, string template, int version)
    {
        await using var scope = pods.A.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TemplateVersions.Add(new TemplateVersion
        {
            TemplateId = template,
            Version = version,
            ManifestJson = MANIFEST,
            PublishedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
        });
        await db.SaveChangesAsync();
    }

    private static async Task<string> DeckOnAsync(TwoInstances pods, HttpClient owner, string? template, int? version)
    {
        var deck = await SharingApi.CreateDeckAsync(owner);
        if (template is not null)
        {
            await PutOnAsync(pods, deck, template, version!.Value);
        }
        return deck;
    }

    private static async Task PutOnAsync(TwoInstances pods, string deck, string template, int version)
    {
        await using var scope = pods.B.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Decks.Where(d => d.Id == deck).ExecuteUpdateAsync(set => set
            .SetProperty(d => d.Template, template)
            .SetProperty(d => d.TemplateVersion, version))).ShouldBe(1);
    }

    private static async Task<int> RunAsync(HttpClient client, string template)
    {
        using var response = await client.PostAsync($"/api/templates/{template}/update-my-decks", null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("count").GetInt32();
    }

    private static async Task<Deck> RowAsync(TwoInstances pods, string deck)
    {
        await using var scope = pods.A.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.AsNoTracking().SingleAsync(d => d.Id == deck);
    }

    private static async Task<long> RevisionAsync(TwoInstances pods, string deck) => (await RowAsync(pods, deck)).Revision;
}
