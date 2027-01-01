using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// What the database itself holds to, and what DeckFileSeed writes.
[TestFixture]
public class DeckFileRowsTests : DeckFileFixture
{
    [Test]
    public async Task Rows_WhenTwoLiveFilesHaveOneName_ShouldBeRefused()
    {
        var deck = await DeckWithSlideAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "a.pdf");
        await DeckFileSeed.AddAsync(Factory, deck, "a.pdf", removed: true);

        await Should.ThrowAsync<DbUpdateException>(() => DeckFileSeed.AddAsync(Factory, deck, "A.pdf"));

        (await RowCountAsync(deck)).ShouldBe(2);
    }

    [TestCase(0)]
    [TestCase(DeckFileLimits.NOTE_MAX + 1)]
    public async Task Rows_WhenANameOrNoteIsOutOfBounds_ShouldBeRefused(int length)
    {
        var deck = await DeckWithSlideAsync();
        var name = length == 0 ? "" : "a.pdf";

        await Should.ThrowAsync<DbUpdateException>(() => DeckFileSeed.AddAsync(Factory, deck, name, versions: [[1]], note: new string('n', length)));
    }

    [Test]
    public async Task Seed_WhenEverythingIsGiven_ShouldWriteRowsAndBlobs()
    {
        var deck = await DeckWithSlideAsync();

        var seeded = await DeckFileSeed.AddAsync(
            Factory, deck, "Plan.pdf", versions: [[1], [2, 3]], slides: [1], note: "Read first", toAudience: true);

        var file = await ReadDbAsync(db => db.DeckFiles.SingleAsync(f => f.Id == seeded.Id));
        (file.NameKey, file.Note, file.ToAudience, file.CurrentVersion, file.RemovedAt).ShouldBe(("plan.pdf", "Read first", true, 2, null));
        (await ReadDbAsync(db => db.DeckFileSlides.CountAsync(l => l.FileId == seeded.Id))).ShouldBe(1);
        (await ReadDbAsync(db => db.DeckFileVersions.Where(v => v.FileId == seeded.Id).OrderBy(v => v.Number).Select(v => v.Bytes).ToListAsync()))
            .ShouldBe([1L, 2L]);
        (await BlobExistsAsync(deck, seeded.VersionIds[1])).ShouldBeTrue();
    }

    [Test]
    public async Task Rows_WhenAddressesAreMade_ShouldKeepThem()
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck);

        var written = await ReadDbAsync(db =>
        {
            // No file yet: the upload's FileId names one that the bytes will make.
            db.DeckFileUploads.Add(new DeckFileUpload
            {
                TokenHash = Guid.NewGuid().ToString("N"), DeckId = deck, FileId = DeckFile.NewId(), Name = "b.pdf",
                UserId = Guid.NewGuid(), ActorName = "Claude", ExpiresAt = Clock.GetUtcNow(),
            });
            db.DeckFileDownloads.Add(new DeckFileDownload
            {
                TokenHash = Guid.NewGuid().ToString("N"), FileId = seeded.Id, VersionId = seeded.VersionIds[0],
                UserId = Guid.NewGuid(), ExpiresAt = Clock.GetUtcNow(),
            });
            return db.SaveChangesAsync();
        });

        written.ShouldBe(2);
    }
}
