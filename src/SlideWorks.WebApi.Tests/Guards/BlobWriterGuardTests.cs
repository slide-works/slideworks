using System.Text.RegularExpressions;
using SlideWorks.WebApi.Features.Backups;

namespace SlideWorks.WebApi.Tests.Guards;

// A backup copies only the blob folders BlobKeyLister names, so a new kind of upload would be left out of every backup and
// nobody would be told. Every file that writes to the blob store is therefore listed here with the folder it writes to and
// whether backups copy it, and so is every other way bytes could get into the store or the data folder.
[TestFixture]
public partial class BlobWriterGuardTests
{
    private const string DECIDE =
        "Decide whether backups copy the new files. If they do, add the folder to FolderNames in "
        + "Features/Backups/Files/BlobKeyLister.cs and to docs/backups.md (its table and its S3 lifecycle rule) and "
        + "docs/self-hosting.md. Either way, list the file in Guards/BlobWriterGuardTests.cs.";

    private sealed record Writer(string File, string Folder, bool Copied, int Calls = 1);

    private static readonly Writer[] WRITERS =
    [
        new("Features/Accounts/Profile/AvatarFiles.cs", "avatars", Copied: true),
        new("Features/DeckFiles/DeckFileStore.cs", "deck-files", Copied: true),
        new("Features/Images/Drafts/Adopt/DraftPictures.cs", "images", Copied: true),
        new("Features/Images/Drafts/Draw/PictureDraftWriter.cs", "picture-drafts", Copied: false),
        new("Features/Images/ImageStore.cs", "images", Copied: true),
        new("Features/Images/ImageUploads.cs", "images", Copied: true),
        new("Features/Pages/Files/PageFileSaves.cs", "page-files", Copied: true),
        new("Features/Pages/Files/PageFiles.cs", "page-files", Copied: true),
        new("Features/Previews/Store/PreviewStore.cs", "previews", Copied: false),
        new("Features/Previews/Store/PreviewUploads.cs", "previews", Copied: false),
        new("Features/Templates/Assets/TemplateAssetStore.cs", "templates", Copied: true),
        new("Infrastructure/Rendering/Queue/Work/DrawWorker.cs", "draws", Copied: false),
        new("Infrastructure/Rendering/Queue/Work/QueuedDraws.cs", "draws", Copied: false),
    ];

    // These call a PutAsync that writes no new kind of file: restore-blobs puts back what a backup held, and the other two
    // are methods of their own that only share the name.
    private static readonly string[] OTHER_PUTS =
    [
        "Features/Backups/Restore/BlobFileTarget.cs",
        "Features/LiveSpeech/Corrections/DeckCorrectionsController.cs",
        "Features/Previews/PreviewFilesController.cs",
    ];

    // The stores behind IBlobStore: nothing else may write to S3 or to the blob table.
    private static readonly string[] STORES = ["Features/Blobs/PostgresBlobStore.cs", "Features/Blobs/S3BlobStore.cs"];

    // The files that find the data folder, and so could write into it without the store. The two renderers keep caches
    // under renders/, which no backup copies; the others hold temporary uploads, or open the store itself.
    private static readonly string[] USE_THE_DATA_FOLDER =
    [
        "Features/Accounts/Profile/AvatarFiles.cs",
        "Features/Backups/Restore/BlobFileTarget.cs",
        "Features/Backups/Restore/RestoreCommands.cs",
        "Features/Blobs/BlobStoreChoice.cs",
        "Features/Images/ImageStore.cs",
        "Features/Templates/Assets/TemplateAssetStore.cs",
        "Infrastructure/Rendering/CachingCardRenderer.cs",
        "Infrastructure/Rendering/CachingPdfRenderer.cs",
    ];

    // Any receiver, so that a store under another name is still seen.
    [GeneratedRegex(@"\.PutAsync\b")]
    private static partial Regex Put();

    [GeneratedRegex(@"\b(PutObject\w*|CopyObject\w*|InitiateMultipartUpload\w*|TransferUtility)\b|\b(INSERT INTO|UPDATE|COPY) \{PostgresBlobSchema\.TABLE\}|\bslideworks_blob\b\s*\(")]
    private static partial Regex DirectWrite();

    [GeneratedRegex(@"\bDATA_PATH_SETTING\b|\bSLIDEWORKS_DATA_PATH\b")]
    private static partial Regex DataFolder();

    [Test]
    public void PutAsync_WhenAFileCallsIt_ShouldBeListedWithItsFolder()
    {
        var found = Matches(Put());
        var expected = WRITERS.Select(w => (w.File, w.Calls))
            .Concat(OTHER_PUTS.Select(file => (File: file, Calls: 1)))
            .OrderBy(w => w.File, StringComparer.Ordinal)
            .ToList();

        found.ShouldBe(expected, DECIDE);
    }

    [Test]
    public void BackedUpFolders_ShouldBeTheOnesTheWritersAreListedWith()
    {
        WRITERS.Where(w => w.Copied).Select(w => w.Folder).Distinct()
            .ShouldBe(BlobKeyLister.Folders, ignoreOrder: true, DECIDE);
        WRITERS.Where(w => !w.Copied).Select(w => w.Folder).ShouldNotContain(folder => BlobKeyLister.Folders.Contains(folder), DECIDE);
    }

    [Test]
    public void S3AndTheBlobTable_ShouldBeWrittenOnlyByTheStores()
    {
        Matches(DirectWrite()).Select(m => m.File).ShouldBe(STORES, DECIDE);
    }

    [Test]
    public void DataFolder_WhenAFileFindsIt_ShouldBeListed()
    {
        Matches(DataFolder()).Select(m => m.File).ShouldBe(USE_THE_DATA_FOLDER, DECIDE);
    }

    // The production files with a match outside comment lines, and how many lines of each match.
    private static List<(string File, int Calls)> Matches(Regex pattern) => ProductionSource.Files(string.Empty)
        .Select(path => (
            File: Path.GetRelativePath(ProductionSource.WebApiDirectory(), path).Replace(Path.DirectorySeparatorChar, '/'),
            Calls: File.ReadLines(path).Count(line => !line.TrimStart().StartsWith("//", StringComparison.Ordinal) && pattern.IsMatch(line))))
        .Where(match => match.Calls > 0)
        .OrderBy(match => match.File, StringComparer.Ordinal)
        .ToList();
}
