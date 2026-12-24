using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews.Sweep;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Images.Drafts.Adopt;
using SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;
using Setting = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.PreviewStorage.Sweep;

// The setting is off on this host: the sweeper runs on any Postgres server.
[NeedsPostgres]
[TestFixture]
[CancelAfter(60000)]
public class PreviewSweeperTests : ApiTestFixture
{
    private readonly SweepBlobStore.Control _blobs = new();
    private CapturedLog _log = new();
    private SweepSeed _seed = null!;
    private Guid _owner;

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.Decorate<IBlobStore>((_, inner) => new SweepBlobStore(inner, _blobs));

    // Only the tests' own sweeps run, so a gate or a refusal meets the sweep it is meant for.
    [OneTimeSetUp]
    public async Task StopTheTimerAndFindSamAsync()
    {
        await Factory.Services.GetServices<IHostedService>().OfType<PreviewSweeper>().Single().StopAsync(default);
        using var response = await Client.GetAsync("/api/decks");
        _seed = new SweepSeed(Factory);
        _owner = await _seed.QueryAsync(db => db.Users.Where(u => u.Email == TestUser.Sam.Email).Select(u => u.Id).SingleAsync());
    }

    [SetUp]
    public void ResetTheStore()
    {
        _log = new CapturedLog();
        _blobs.Gate = new Gate();
        _blobs.Refused = null;
    }

    [TearDown]
    public void DisposeTheLog() => _log.Dispose();

    [Test]
    public async Task Sweep_WhenPreviewExpired_ShouldRemoveRowsAndBlobs()
    {
        var preview = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());

        await Sweeper().SweepAsync(default);

        (await _seed.RowsAsync(preview.Id)).ShouldBe((0, 0, 0));
        (await _seed.StoredAsync(preview.Picture), await _seed.StoredAsync(preview.File)).ShouldBe((false, false));
    }

    [Test]
    public async Task Sweep_WhenSettingIsOff_ShouldStillRemove()
    {
        Factory.Services.GetRequiredService<Setting>().On.ShouldBeFalse();
        var preview = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());
        using var sweeper = Sweeper();

        await sweeper.StartAsync(default);

        (await _seed.RowsAsync(preview.Id)).ShouldBe((0, 0, 0));
        await sweeper.StopAsync(default);
    }

    [Test]
    public async Task Sweep_WhenFifteenMinutesPass_ShouldSweepAgain()
    {
        using var sweeper = Sweeper();
        await sweeper.StartAsync(default);
        var preview = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());

        Clock.Advance(TimeSpan.FromMinutes(15));

        // Only the timer can have deleted the file. A second sweep then waits for the timer's to finish.
        var deleted = _blobs.Deleted.WhenAsync(keys => keys.Contains(preview.File));
        (await Task.WhenAny(deleted, Task.Delay(Gate.DefaultLimit))).ShouldBeSameAs(deleted);
        await sweeper.StopAsync(default);
        await sweeper.SweepAsync(default);
        (await _seed.RowsAsync(preview.Id)).ShouldBe((0, 0, 0));
    }

    [Test]
    public async Task Sweep_WhenABlobWontGo_ShouldKeepItsRow()
    {
        var stuck = await _seed.PreviewAsync(_owner, Clock.GetUtcNow() - TimeSpan.FromMinutes(1));
        var other = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());
        _blobs.Refused = stuck.Picture;

        await Sweeper().SweepAsync(default);

        (await _seed.RowsAsync(stuck.Id)).ShouldBe((1, 1, 1));
        (await _seed.RowsAsync(other.Id)).ShouldBe((0, 0, 0), "the sweep went on past the failing preview");
        string.Join('\n', _log.Lines).ShouldContain(nameof(IOException));
        string.Join('\n', _log.Lines).ShouldNotContain(stuck.Picture);

        _blobs.Refused = null;
        await Sweeper().SweepAsync(default);

        (await _seed.RowsAsync(stuck.Id)).ShouldBe((0, 0, 0));
    }

    [Test]
    public async Task Sweep_WhenTwoNodesSweep_ShouldNotFail()
    {
        var preview = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());
        _blobs.Gate.Arm(preview.Picture);

        var first = Sweeper().SweepAsync(default);
        await _blobs.Gate.EnteredAsync();
        // The first node holds the preview, so the second passes it by without waiting.
        var second = Sweeper().SweepAsync(default);
        (await Task.WhenAny(second, Task.Delay(Gate.DefaultLimit))).ShouldBeSameAs(second);
        await second;
        var held = await _seed.RowsAsync(preview.Id);
        _blobs.Gate.Release();
        await first;

        held.ShouldBe((1, 1, 1));
        (await _seed.RowsAsync(preview.Id)).ShouldBe((0, 0, 0));
        _log.Lines.ShouldNotContain(line => line.Contains("failed", StringComparison.Ordinal));
    }

    [Test]
    public async Task Sweep_WhenPreviewIsReopenedMidSweep_ShouldKeepIt()
    {
        var first = await _seed.PreviewAsync(_owner, Clock.GetUtcNow() - TimeSpan.FromMinutes(1));
        var reopened = await _seed.PreviewAsync(_owner, Clock.GetUtcNow());
        _blobs.Gate.Arm(first.Picture);

        var sweep = Sweeper().SweepAsync(default);
        await _blobs.Gate.EnteredAsync();
        // Listed as expired already, and extended before the sweep gets to it, as OpenAsync does.
        var later = Clock.GetUtcNow() + TimeSpan.FromHours(1);
        await _seed.QueryAsync(db => db.Previews.Where(p => p.Id == reopened.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(p => p.ExpiresAt, later)));
        _blobs.Gate.Release();
        await sweep;

        (await _seed.RowsAsync(first.Id)).ShouldBe((0, 0, 0));
        (await _seed.RowsAsync(reopened.Id)).ShouldBe((1, 1, 1));
        (await _seed.StoredAsync(reopened.Picture)).ShouldBeTrue();
    }

    [Test]
    public async Task Sweep_WhenNotExpired_ShouldKeepEverything()
    {
        var expiresAt = Clock.GetUtcNow() + TimeSpan.FromSeconds(1);
        var preview = await _seed.PreviewAsync(_owner, expiresAt);
        var draft = await PictureDraftSeed.AddAsync(Factory, _owner, Clock.GetUtcNow(), [1, 2, 3], TimeSpan.FromSeconds(1));
        var result = await _seed.BlobAsync($"draws/1-{Guid.NewGuid()}");
        var font = await _seed.BlobAsync();
        var drawing = await _seed.DrawingAsync(TimeSpan.FromMinutes(9), new FontWork(font), result);

        await Sweeper().SweepAsync(default);

        (await _seed.RowsAsync(preview.Id)).ShouldBe((1, 1, 1));
        (await _seed.DraftAsync(draft), await _seed.DrawingExistsAsync(drawing)).ShouldBe((true, true));
        (await _seed.StoredAsync(preview.Picture), await _seed.StoredAsync(preview.File), await _seed.StoredAsync($"picture-drafts/{draft}"))
            .ShouldBe((true, true, true));
        (await _seed.StoredAsync(result), await _seed.StoredAsync(font)).ShouldBe((true, true));
    }

    [Test]
    public async Task Sweep_WhenDraftExpired_ShouldRemoveItAndLeaveTheDecksCopy()
    {
        var draft = await PictureDraftSeed.AddAsync(Factory, _owner, Clock.GetUtcNow(), [1, 2, 3], TimeSpan.Zero);
        var copy = await _seed.BlobAsync(ImageStore.KeyFor("dk_sweep00001", draft));
        await _seed.QueryAsync(db => db.PictureDrafts.Where(d => d.Id == draft)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.UsedInDeckId, "dk_sweep00001")));

        await Sweeper().SweepAsync(default);

        (await _seed.DraftAsync(draft), await _seed.StoredAsync($"picture-drafts/{draft}")).ShouldBe((false, false));
        (await _seed.StoredAsync(copy)).ShouldBeTrue();
    }

    [Test]
    public async Task Sweep_WhenDrawingIsTenMinutesPastItsDeadline_ShouldRemoveItWithItsBlobs()
    {
        var result = await _seed.BlobAsync($"draws/2-{Guid.NewGuid()}");
        var font = await _seed.BlobAsync();
        var drawing = await _seed.DrawingAsync(TimeSpan.FromMinutes(11), new FontWork(font), result);

        await Sweeper().SweepAsync(default);

        (await _seed.DrawingExistsAsync(drawing)).ShouldBeFalse();
        (await _seed.StoredAsync(result), await _seed.StoredAsync(font)).ShouldBe((false, false));
    }

    // As a row a newer build queued looks after a rollback.
    [Test]
    public async Task Sweep_WhenDrawingIsOfAnUnknownKind_ShouldStillRemoveItAndItsResult()
    {
        var result = await _seed.BlobAsync($"draws/3-{Guid.NewGuid()}");
        var drawing = await _seed.DrawingAsync(TimeSpan.FromMinutes(11), new PdfWork("dk_sweep00002"), result, """{"kind":"hologram"}""");

        await Sweeper().SweepAsync(default);

        (await _seed.DrawingExistsAsync(drawing)).ShouldBeFalse();
        (await _seed.StoredAsync(result)).ShouldBeFalse();
    }

    // A node of its own, as each server has.
    private PreviewSweeper Sweeper()
    {
        using var logs = LoggerFactory.Create(logging => logging.AddProvider(_log));
        return ActivatorUtilities.CreateInstance<PreviewSweeper>(Factory.Services, logs.CreateLogger<PreviewSweeper>());
    }
}
