using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The one-time file addresses nobody can use any more: their rows go a day after they expire.
[TestFixture]
public class DeckFileAddressSweeperTests : GuestFilesFixture
{
    private CapturingLoggerProvider _log = null!;

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => _log = CapturingLoggerProvider.Replace<DeckFileAddressSweeper>(services);

    [Test]
    public async Task Sweep_WhenAnAddressExpiredMoreThanADayAgo_ShouldDeleteItsRow()
    {
        var (deck, _) = await GoLiveAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        // Expiry as it stands when the sweep runs, an interval from now.
        var limit = Clock.GetUtcNow() + DeckFileAddressSweeper.INTERVAL - DeckFileAddressSweeper.KEPT;
        var old = limit - TimeSpan.FromMinutes(1);
        var recent = limit + TimeSpan.FromMinutes(1);
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var sessionId = await db.AudienceSessions.Where(s => s.DeckId == deck).Select(s => s.Id).SingleAsync();
            var versionId = await db.DeckFileVersions.Where(v => v.FileId == file.Id).Select(v => v.Id).SingleAsync();
            foreach (var (token, expiresAt) in new[] { ("old", old), ("recent", recent) })
            {
                db.DeckFileGuestLinks.Add(new DeckFileGuestLink { TokenHash = $"link-{token}", FileId = file.Id, GuestId = "guest", SessionId = sessionId, ExpiresAt = expiresAt });
                db.DeckFileUploads.Add(new DeckFileUpload { TokenHash = $"upload-{token}", DeckId = deck, FileId = file.Id, Name = "a.txt", ActorName = "Agent", ExpiresAt = expiresAt });
                db.DeckFileDownloads.Add(new DeckFileDownload { TokenHash = $"download-{token}", FileId = file.Id, VersionId = versionId, ExpiresAt = expiresAt });
            }
            await db.SaveChangesAsync();
        }

        var swept = _log.WhenLogged(line => line.Contains("expired deck file addresses"));
        Clock.Advance(DeckFileAddressSweeper.INTERVAL);
        await swept;

        _log.Lines.ShouldContain(line => line.EndsWith("Deleted 3 expired deck file addresses"));
        (await HashesAsync()).ShouldBe(["download-recent", "link-recent", "upload-recent"], ignoreOrder: true);
    }

    [Test]
    public async Task Stop_WhenAskedAgainAfterItWasDisposed_ShouldDoNothing()
    {
        var sweeper = new DeckFileAddressSweeper(
            Factory.Services.GetRequiredService<IServiceScopeFactory>(), Clock, NullLogger<DeckFileAddressSweeper>.Instance);
        await sweeper.StartAsync(CancellationToken.None);
        await sweeper.StopAsync(CancellationToken.None);
        sweeper.Dispose();

        await Should.NotThrowAsync(() => sweeper.StopAsync(CancellationToken.None));
    }

    private async Task<List<string>> HashesAsync()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return [.. await db.DeckFileGuestLinks.Select(l => l.TokenHash).ToListAsync(),
            .. await db.DeckFileUploads.Select(u => u.TokenHash).ToListAsync(),
            .. await db.DeckFileDownloads.Select(d => d.TokenHash).ToListAsync()];
    }
}
