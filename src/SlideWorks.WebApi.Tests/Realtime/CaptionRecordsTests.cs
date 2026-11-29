using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// The per-line records (SW-884 L8, L9, D4): text only when the run keeps the transcript, and never a throw.
[TestFixture]
[CancelAfter(60000)]
public class CaptionRecordsTests : ApiTestFixture
{
    [Test]
    public async Task Line_WhenKeepTranscriptOff_ShouldStoreLineWithoutText()
    {
        var deck = await NewDeckAsync();
        var run = Guid.NewGuid();

        var id = await Records.LineAsync(deck, Segment(1), Room(run, false), Clock.GetUtcNow(), CancellationToken.None);

        var row = await ReadLineAsync(id);
        row.Text.ShouldBeNull();
        (row.RunId, row.Seq, row.Lang, row.Slide, row.SttModelId).ShouldBe((run, 1, "en", 2, "parakeet"));
    }

    [Test]
    public async Task Line_WhenKeepTranscriptOn_ShouldStoreText()
    {
        var deck = await NewDeckAsync();

        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), true), Clock.GetUtcNow(), CancellationToken.None);

        (await ReadLineAsync(id)).Text.ShouldBe("Slice the action first.");
    }

    [Test]
    public async Task Delivery_WhenLineStored_ShouldStoreARowForTheLine()
    {
        var deck = await NewDeckAsync();
        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);

        await Records.DeliveryAsync(id, "th", TranslationOutcome.Translated, "gemma", 120, 8, CancellationToken.None);

        await using var scope = Factory.Services.CreateAsyncScope();
        var rows = await scope.ServiceProvider.GetRequiredService<AppDbContext>().CaptionDeliveries.Where(d => d.LineId == id).ToListAsync();
        rows.Select(d => (d.Lang, d.Outcome, d.TranslateModelId, d.TranslateMs, d.SendMs)).ShouldBe([("th", TranslationOutcome.Translated, "gemma", 120, 8)]);
    }

    [Test]
    public async Task Line_ShouldStoreTheSegmentsEpochHeardAt()
    {
        var deck = await NewDeckAsync();
        var segment = Segment(1);

        var id = await Records.LineAsync(deck, segment, Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);

        var row = await ReadLineAsync(id);
        row.HeardAtMs.ShouldBe(segment.HeardAtMs);
        row.HeardAtMs.ShouldBeGreaterThan(int.MaxValue);
    }

    [Test]
    public async Task Delivery_WhenDatabaseFails_ShouldNotThrow()
    {
        var missingLine = Guid.NewGuid();

        var delivery = async () => await Records.DeliveryAsync(missingLine, "th", TranslationOutcome.TimedOut, null, 1, 1, CancellationToken.None);

        await Should.NotThrowAsync(delivery);
        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().CaptionDeliveries.AnyAsync(d => d.LineId == missingLine)).ShouldBeFalse();
    }

    [Test]
    public async Task Cleanup_WhenCalled_ShouldWriteTheThreeColumns()
    {
        var deck = await NewDeckAsync();
        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);

        await Records.CleanupAsync(id, new CleanupResult(CleanupOutcome.Cleaned, "kubectl get pods", "cleanup", 312), CancellationToken.None);

        var row = await ReadLineAsync(id);
        (row.CleanupOutcome, row.CleanupModelId, row.CleanupMs).ShouldBe((CleanupOutcome.Cleaned, "cleanup", 312));
    }

    [Test]
    public async Task Cleanup_WhenCalledTwiceForTheSameLine_ShouldOverwrite()
    {
        var deck = await NewDeckAsync();
        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);
        await Records.CleanupAsync(id, new CleanupResult(CleanupOutcome.TimedOut, "um", "cleanup", 800), CancellationToken.None);

        await Records.CleanupAsync(id, new CleanupResult(CleanupOutcome.Cleaned, "hello", "cleanup", 1900), CancellationToken.None);

        var row = await ReadLineAsync(id);
        (row.CleanupOutcome, row.CleanupMs).ShouldBe((CleanupOutcome.Cleaned, 1900));
    }

    [Test]
    public async Task Cleanup_WhenLineWasNeverCleaned_ShouldLeaveOutcomeNull()
    {
        var deck = await NewDeckAsync();

        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);

        (await ReadLineAsync(id)).CleanupOutcome.ShouldBeNull();
    }

    [Test]
    public async Task Cleanup_WhenLineIdIsEmpty_ShouldSkipWithoutThrowing()
    {
        var deck = await NewDeckAsync();
        var id = await Records.LineAsync(deck, Segment(1), Room(Guid.NewGuid(), false), Clock.GetUtcNow(), CancellationToken.None);
        var cleanup = async () => await Records.CleanupAsync(Guid.Empty, new CleanupResult(CleanupOutcome.Failed, "x", null, 5), CancellationToken.None);

        await Should.NotThrowAsync(cleanup);
        (await ReadLineAsync(id)).CleanupOutcome.ShouldBeNull();
    }

    [Test]
    public async Task Cleanup_WhenLineDoesNotExist_ShouldNotThrow()
    {
        var cleanup = async () => await Records.CleanupAsync(Guid.NewGuid(), new CleanupResult(CleanupOutcome.Failed, "x", null, 5), CancellationToken.None);

        await Should.NotThrowAsync(cleanup);
    }

    private ICaptionRecords Records => Factory.Services.GetRequiredService<ICaptionRecords>();

    private async Task<string> NewDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await DeckSeed.CreateDeckAsync(agent);
    }

    private async Task<SlideWorks.WebApi.Features.LiveSpeech.Data.CaptionLineRow> ReadLineAsync(Guid id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().CaptionLines.SingleAsync(l => l.Id == id);
    }

    private CaptionSegment Segment(long seq)
        => new(seq, CaptionKind.Final, "en", 2, Clock.GetUtcNow().ToUnixTimeMilliseconds() - 500, 90, "Slice the action first.", "parakeet", 0.9);

    private static CaptionsRoomState Room(Guid run, bool keep)
        => CaptionsRoomState.Off with { State = CaptionsRunState.Live, RunId = run, KeepTranscript = keep };
}
