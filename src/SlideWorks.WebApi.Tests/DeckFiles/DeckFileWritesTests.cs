using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

[TestFixture]
public class DeckFileWritesTests : DeckFileFixture
{
    private readonly FailingActivity _activity = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddScoped<IActivityLog>(provider => new FailingActivityLog(
            new EfActivityLog(provider.GetRequiredService<AppDbContext>(), provider.GetRequiredService<TimeProvider>()), _activity));
    };

    [TearDown]
    public void Heal() => _activity.Failing = false;

    [Test]
    public async Task Write_WhenAFileChanges_ShouldSendOneEventAndOneEntry()
    {
        var deck = await DeckWithSlideAsync();
        var before = await StateAsync(deck);
        using var marker = Subscribe(deck);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var saved = await AddAsync(deck, "notes.pdf");

        (await marker.BeforeMarkerAsync()).ShouldBe([new DeckFilesChanged(deck)]);
        var after = await StateAsync(deck);
        after.Entries.Except(before.Entries).ShouldBe(["files: added notes.pdf"]);
        after.Revision.ShouldBe(before.Revision);
        after.UpdatedAt.ShouldBe(before.UpdatedAt);
        saved.Version.ShouldBe(1);
    }

    [Test]
    public async Task Write_WhenNothingChanged_ShouldRecordAndSendNothing()
    {
        var deck = await DeckWithSlideAsync();
        var before = await StateAsync(deck);
        using var marker = Subscribe(deck);
        await using var scope = Factory.Services.CreateAsyncScope();

        await scope.ServiceProvider.GetRequiredService<DeckFileWrites>()
            .RunAsync(deck, Sam, null, _ => Task.FromResult<string?>(null), CancellationToken.None);

        (await marker.BeforeMarkerAsync()).ShouldBeEmpty();
        (await StateAsync(deck)).Entries.ShouldBe(before.Entries);
    }

    [Test]
    public async Task Write_WhenTheEntryCannotBeSaved_ShouldWriteNothing()
    {
        var deck = await DeckWithSlideAsync();
        var received = await ReceiveAsync(deck);
        using var marker = Subscribe(deck);
        _activity.Failing = true;

        await Should.ThrowAsync<IOException>(() => SaveAsync(NewFile(deck, "a.pdf"), received));

        (await RowCountAsync(deck)).ShouldBe(0);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
        (await marker.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenTwoArriveForTheLastPlace_ShouldRefuseOne()
    {
        var deck = await DeckWithSlideAsync();
        for (var number = 1; number < DeckFileLimits.FILES_MAX; number++)
        {
            await DeckFileSeed.AddAsync(Factory, deck, $"{number}.pdf");
        }

        var first = await ReceiveAsync(deck);
        var second = await ReceiveAsync(deck);

        var saves = new[] { SaveAsync(NewFile(deck, "first.pdf"), first), SaveAsync(NewFile(deck, "second.pdf"), second) };
        await Task.WhenAll(saves).ContinueWith(_ => { }, TaskScheduler.Default);

        var refused = saves.Where(s => s.IsFaulted).ShouldHaveSingleItem();
        refused.Exception!.InnerException.ShouldBeOfType<DeckFileRefusedException>().Error.ShouldBe("files_full");
        var loser = refused == saves[0] ? first : second;
        var winner = refused == saves[0] ? second : first;
        (await BlobExistsAsync(deck, loser.VersionId)).ShouldBeFalse();
        (await BlobExistsAsync(deck, winner.VersionId)).ShouldBeTrue();
        (await RowCountAsync(deck)).ShouldBe(DeckFileLimits.FILES_MAX);
    }

    [Test]
    public async Task Add_WhenTheDeckIsFull_ShouldStillTakeTheTwentiethFilesNextVersion()
    {
        var deck = await DeckWithSlideAsync();
        var last = "";
        for (var number = 1; number <= DeckFileLimits.FILES_MAX; number++)
        {
            last = (await DeckFileSeed.AddAsync(Factory, deck, $"{number}.pdf")).Id;
        }

        var saved = await SaveAsync(NextVersion(deck, last), await ReceiveAsync(deck));

        saved.Version.ShouldBe(2);
        saved.Name.ShouldBe("20.pdf");
    }

    [Test]
    public async Task Add_WhenTheNameDiffersOnlyByCase_ShouldBeRefused()
    {
        var deck = await DeckWithSlideAsync();
        var first = await AddAsync(deck, "Notes.pdf");
        var received = await ReceiveAsync(deck);

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => SaveAsync(NewFile(deck, "NOTES.PDF"), received));

        refused.Error.ShouldBe("file_name_taken");
        refused.FileId.ShouldBe(first.FileId);
        refused.Message.ShouldBe("This deck already has Notes.pdf.");
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
    }

    [Test]
    public async Task Add_WhenBothAreKept_ShouldNumberTheNewOne()
    {
        var deck = await DeckWithSlideAsync();
        await AddAsync(deck, "notes.pdf");

        var saved = await SaveAsync(NewFile(deck, "Notes.pdf") with { KeepBoth = true }, await ReceiveAsync(deck));

        saved.Name.ShouldBe("Notes (2).pdf");
    }

    [Test]
    public async Task Add_WhenARemovedFileHadTheName_ShouldTakeIt()
    {
        var deck = await DeckWithSlideAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "notes.pdf", removed: true);

        var saved = await AddAsync(deck, "notes.pdf");

        saved.Name.ShouldBe("notes.pdf");
    }

    [Test]
    public async Task Replace_WhenTwoVersionsArriveAtOnce_ShouldNumberThemTwoAndThree()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        var first = await ReceiveAsync(deck);
        var second = await ReceiveAsync(deck);

        var saved = await Task.WhenAll(SaveAsync(NextVersion(deck, file.Id), first), SaveAsync(NextVersion(deck, file.Id), second));

        saved.Select(s => s.Version).Order().ShouldBe([2, 3]);
    }

    [Test]
    public async Task Replace_WhenAnEarlierVersionIsInUse_ShouldNumberAfterTheHighest()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, versions: [[1], [2], [3]], inUse: 1);

        var saved = await SaveAsync(NextVersion(deck, file.Id), await ReceiveAsync(deck));

        saved.Version.ShouldBe(4);
        (await StateAsync(deck)).Entries.ShouldContain("files: replaced handout.pdf");
    }

    [Test]
    public async Task Replace_WhenSlidesNoteAndAudienceAreGiven_ShouldSetThemInOneEntry()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        var slide = await SlideIdAsync(deck);
        var before = await StateAsync(deck);
        var save = NextVersion(deck, file.Id) with { Name = "new.pdf", Note = "Bring this", SlideIds = [slide], ToAudience = true };

        await SaveAsync(save, await ReceiveAsync(deck));

        var stored = await ReadDbAsync(db => db.DeckFiles.SingleAsync(f => f.Id == file.Id));
        (stored.Name, stored.Note, stored.ToAudience, stored.CurrentVersion).ShouldBe(("new.pdf", "Bring this", true, 2));
        (await ReadDbAsync(db => db.DeckFileSlides.Where(l => l.FileId == file.Id).Select(l => l.SlideId).ToListAsync())).ShouldBe([slide]);
        (await StateAsync(deck)).Entries.Except(before.Entries).ShouldBe(["files: replaced new.pdf"]);
    }

    [Test]
    public async Task Replace_WhenTheFileWasRemoved_ShouldBeRefused()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, removed: true);
        var received = await ReceiveAsync(deck);

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => SaveAsync(NextVersion(deck, file.Id), received));

        refused.Error.ShouldBe("file_not_found");
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
    }

    [Test]
    public async Task Add_WhenTheSlideIsDeletedWhileTheBytesArrive_ShouldBeRefused()
    {
        var deck = await DeckWithSlideAsync();
        var slide = await SlideIdAsync(deck);
        var received = await ReceiveAsync(deck);
        await ReadDbAsync(db => db.Slides.Where(s => s.Id == slide).ExecuteUpdateAsync(s => s.SetProperty(x => x.DeletedAt, Clock.GetUtcNow())));

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(
            () => SaveAsync(NewFile(deck, "a.pdf") with { SlideIds = [slide] }, received));

        refused.Error.ShouldBe("slide_unknown");
        (await RowCountAsync(deck)).ShouldBe(0);
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
    }

    [Test]
    public async Task Add_WhenALiveSlideIsGiven_ShouldLinkTheNewFileToIt()
    {
        var deck = await DeckWithSlideAsync();
        var slide = await SlideIdAsync(deck);

        var saved = await SaveAsync(NewFile(deck, "a.pdf") with { SlideIds = [slide] }, await ReceiveAsync(deck));

        (await ReadDbAsync(db => db.DeckFileSlides.Where(l => l.FileId == saved.FileId).Select(l => l.SlideId).ToListAsync())).ShouldBe([slide]);
    }

    [Test]
    public async Task Add_WhenTwoFilesOfOneNameArriveAtOnce_ShouldRefuseOne()
    {
        var deck = await DeckWithSlideAsync();
        var first = await ReceiveAsync(deck);
        var second = await ReceiveAsync(deck);

        var saves = new[] { SaveAsync(NewFile(deck, "same.pdf"), first), SaveAsync(NewFile(deck, "same.pdf"), second) };
        await Task.WhenAll(saves).ContinueWith(_ => { }, TaskScheduler.Default);

        var refused = saves.Where(s => s.IsFaulted).ShouldHaveSingleItem();
        refused.Exception!.InnerException.ShouldBeOfType<DeckFileRefusedException>().Error.ShouldBe("file_name_taken");
        var loser = refused == saves[0] ? first : second;
        var winner = refused == saves[0] ? second : first;
        (await BlobExistsAsync(deck, loser.VersionId)).ShouldBeFalse();
        (await BlobExistsAsync(deck, winner.VersionId)).ShouldBeTrue();
        (await RowCountAsync(deck)).ShouldBe(1);
    }

    [Test]
    public async Task Write_WhenTheContextHasUnsavedChanges_ShouldRefuseAndKeepThem()
    {
        var deck = await DeckWithSlideAsync();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.Decks.SingleAsync(d => d.Id == deck);
        row.Revision++;
        var ran = false;
        Task<string?> Change(CancellationToken ct)
        {
            ran = true;
            return Task.FromResult<string?>(null);
        }

        await Should.ThrowAsync<InvalidOperationException>(() => scope.ServiceProvider.GetRequiredService<DeckFileWrites>()
            .RunAsync(deck, Sam, null, Change, CancellationToken.None));

        ran.ShouldBeFalse();
        db.ChangeTracker.HasChanges().ShouldBeTrue();
    }

    [Test]
    public async Task Write_WhenASaveIsRefused_ShouldLeaveNothingToSave()
    {
        var deck = await DeckWithSlideAsync();
        var slide = await SlideIdAsync(deck);
        var received = await ReceiveAsync(deck);
        // The slide link is on the context by the time the note is refused.
        var save = NewFile(deck, "a.pdf") with { SlideIds = [slide], Note = new string('a', DeckFileLimits.NOTE_MAX + 1) };
        await using var scope = Factory.Services.CreateAsyncScope();

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(() => Store(scope).SaveAsync(save, received, CancellationToken.None));

        refused.Error.ShouldBe("note_too_long");
        scope.ServiceProvider.GetRequiredService<AppDbContext>().ChangeTracker.HasChanges().ShouldBeFalse();
    }

    [Test]
    public async Task Replace_WhenTheContextTracksAFileSinceRemoved_ShouldBeRefused()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        var received = await ReceiveAsync(deck);
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckFiles.SingleAsync(f => f.Id == file.Id);
        await ReadDbAsync(db => db.DeckFiles.Where(f => f.Id == file.Id).ExecuteUpdateAsync(f => f.SetProperty(x => x.RemovedAt, Clock.GetUtcNow())));

        var refused = await Should.ThrowAsync<DeckFileRefusedException>(
            () => Store(scope).SaveAsync(NextVersion(deck, file.Id), received, CancellationToken.None));

        refused.Error.ShouldBe("file_not_found");
        (await BlobExistsAsync(deck, received.VersionId)).ShouldBeFalse();
    }

    [Test]
    public async Task Replace_WhenTheContextTracksAFileSinceRenamed_ShouldUseTheNewName()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        var received = await ReceiveAsync(deck);
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckFiles.SingleAsync(f => f.Id == file.Id);
        await ReadDbAsync(db => db.DeckFiles.Where(f => f.Id == file.Id)
            .ExecuteUpdateAsync(f => f.SetProperty(x => x.Name, "renamed.pdf").SetProperty(x => x.NameKey, "renamed.pdf")));

        var saved = await Store(scope).SaveAsync(NextVersion(deck, file.Id), received, CancellationToken.None);

        saved.Name.ShouldBe("renamed.pdf");
        (await StateAsync(deck)).Entries.ShouldContain("files: replaced renamed.pdf");
    }

    private Task<Guid> SlideIdAsync(string deck) => ReadDbAsync(db => db.Slides.Where(s => s.DeckId == deck).Select(s => s.Id).SingleAsync());

    private DeckEventsUntilMarker Subscribe(string deck) => DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

    private Task<(List<string> Entries, long Revision, DateTimeOffset UpdatedAt)> StateAsync(string deck)
        => ReadDbAsync(async db =>
        {
            var row = await db.Decks.AsNoTracking().SingleAsync(d => d.Id == deck);
            var entries = await db.ActivityEntries.Where(e => e.DeckId == deck).Select(e => e.Summary).ToListAsync();
            return (entries, row.Revision, row.UpdatedAt);
        });
}
