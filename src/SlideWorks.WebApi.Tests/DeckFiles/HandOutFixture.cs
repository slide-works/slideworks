using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// What the Hand out tests share: a live deck of two slides, the press, and holds on the real services. BeforeAccess runs
// before a press's last access check, so before it reads or writes anything; BeforeEntry runs inside its write, under the
// deck's lock and before the commit.
public abstract class HandOutFixture : GuestFilesFixture
{
    protected Func<string, Task>? BeforeAccess { get; set; }

    protected Func<string, Task>? BeforeEntry { get; set; }

    // The decks whose next refreshes of the phones fail.
    protected RefreshFaults Faults { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddScoped<DeckAccess>();
        services.AddScoped<IDeckAccess>(provider => new HeldDeckAccess(
            provider.GetRequiredService<DeckAccess>(), deck => BeforeAccess?.Invoke(deck) ?? Task.CompletedTask));
        services.AddScoped<IActivityLog>(provider => new HeldActivityLog(
            new EfActivityLog(provider.GetRequiredService<AppDbContext>(), provider.GetRequiredService<TimeProvider>()),
            deck => BeforeEntry?.Invoke(deck) ?? Task.CompletedTask));
        services.Decorate<IAudienceRelay>((_, inner) => new FaultyRelay(inner, Faults));
    };

    [TearDown]
    public void Unhook()
    {
        BeforeAccess = null;
        BeforeEntry = null;
        Faults.Clear();
    }

    protected async Task<(string Deck, string Code)> GoLiveWithTwoSlidesAsync()
    {
        var deck = await DeckWithTwoSlidesAsync();
        return (deck, await StartAsync(deck));
    }

    protected async Task<string> DeckWithTwoSlidesAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "How", "items": ["Three", "Four"] }""");
        return deck;
    }

    // A file for the audience that waits for Hand out: it goes with the first slide.
    protected async Task<string> GivenWaitingFileAsync(string deck, string name = "worksheet.pdf")
        => (await DeckFileSeed.AddAsync(Factory, deck, name, slides: [1], toAudience: true)).Id;

    protected static Task<HttpResponseMessage> PressAsync(HttpClient client, string deck, string file)
        => client.PostAsync(DeckFileRoutes.Url(deck, $"/{file}/hand-out"), null);

    protected async Task<int> StatusOfPressAsync(string deck, string file)
    {
        using var response = await PressAsync(Client, deck, file);
        return (int)response.StatusCode;
    }

    protected async Task<T> ReadDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    // A write through DeckFileWrites, as the audience switch makes it.
    protected async Task SetAudienceAsync(string deck, string file, bool audience)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await scope.ServiceProvider.GetRequiredService<DeckFileWrites>().RunAsync(
            deck,
            new DeckFileActor(TestUser.Sam.Name, ActorKind.Person, ActorVia.Web, null),
            null,
            async ct =>
            {
                (await db.DeckFiles.SingleAsync(f => f.Id == file, ct)).ToAudience = audience;
                return audience ? "gave a file to the audience" : "kept a file for presenters";
            },
            CancellationToken.None);
    }

    protected Task<int> HandoutCountAsync(string file) => ReadDbAsync(db => db.DeckFileHandouts.CountAsync(h => h.FileId == file));

    protected Task<Guid> OpenSessionAsync(string deck)
        => ReadDbAsync(db => db.AudienceSessions.Where(s => s.DeckId == deck && s.EndedAt == null).Select(s => s.Id).SingleAsync());

    protected async Task<IReadOnlyList<string>> HandedOutEntriesAsync(string deck)
        => [.. (await Client.SummariesAsync(deck)).Where(summary => summary.StartsWith("handed out", StringComparison.Ordinal))];

    protected async Task<IReadOnlyList<string>> RoomAsync(string deck, Guid session)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return [.. (await scope.ServiceProvider.GetRequiredService<RoomFiles>().ForSessionAsync(deck, session)).Select(f => f.Id)];
    }

    protected static FilesChangedFeed Watch(IServiceProvider services, string deck) => new(services.GetRequiredService<IDeckEvents>(), deck);

    protected static IReadOnlyList<string> FileIds(JsonElement state)
        => state.TryGetProperty("files", out var files) ? [.. files.EnumerateArray().Select(f => f.Text("id"))] : [];
}
