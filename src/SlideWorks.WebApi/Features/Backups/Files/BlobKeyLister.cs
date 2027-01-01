using System.Runtime.CompilerServices;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Features.Backups;

// The keys of the uploaded files in a folder or in a Postgres blob database. A file in S3 is never listed. Only the
// folders uploads are stored in count: anything else beside them (the database, the key folder, previews, drafts,
// drawings) is never a file of a backup. A folder store's symbolic links are left alone, as the store refuses to read
// through one, and so is a file whose name the store refuses. Each is logged so that nobody loses a file without hearing
// of it.
public sealed class BlobKeyLister(BlobStoreChoice choice, IConfiguration configuration, ILogger logger)
{
    private const int PAGE_SIZE = 500;

    private const string PAGE_SQL = $"""
        SELECT key FROM {PostgresBlobSchema.TABLE}
        WHERE key > @last AND split_part(key, '/', 1) = ANY(@folders)
        ORDER BY key LIMIT @limit
        """;

    private static readonly string[] FolderNames = ["images", "templates", "avatars", "page-files", "deck-files"];

    // The blob store's folders whose files a backup copies. BlobWriterGuardTests holds every writer against this list.
    public static IReadOnlyList<string> Folders => FolderNames;

    // Hidden files count, and a folder that can't be read is an error, not an empty one.
    private static readonly EnumerationOptions Everything = new() { AttributesToSkip = 0, IgnoreInaccessible = false };

    public IAsyncEnumerable<string> ListAsync(CancellationToken cancellationToken) => choice.Kind switch
    {
        BlobStoreKind.File => ListFolderAsync(cancellationToken),
        BlobStoreKind.Postgres => ListTableAsync(cancellationToken),
        _ => throw new InvalidOperationException("Files in S3 are never listed."),
    };

    private static bool IsUploadedFile(string key)
    {
        var parts = key.Split('/');
        return parts.Length > 1
            && FolderNames.Contains(parts[0], StringComparer.Ordinal)
            && !parts.Any(part => part.StartsWith('.'))
            && !key.EndsWith(BlobKey.TEMP_SUFFIX, StringComparison.Ordinal);
    }

    private async IAsyncEnumerable<string> ListFolderAsync([EnumeratorCancellation] CancellationToken cancellationToken)
    {
        await Task.CompletedTask;
        // The store made the root when it was opened, so a root that is gone is an error.
        var pending = new Stack<(DirectoryInfo Directory, string Key)>();
        foreach (var entry in Entries(new DirectoryInfo(choice.Description)))
        {
            if (FolderNames.Contains(entry.Name, StringComparer.Ordinal) && !IsLink(entry, entry.Name) && entry is DirectoryInfo folder)
            {
                pending.Push((folder, entry.Name));
            }
        }

        while (pending.TryPop(out var current))
        {
            cancellationToken.ThrowIfCancellationRequested();
            IReadOnlyList<FileSystemInfo> entries;
            try
            {
                entries = Entries(current.Directory);
            }
            catch (DirectoryNotFoundException)
            {
                // Removed since its parent was read, with everything in it.
                continue;
            }

            foreach (var entry in entries)
            {
                var key = $"{current.Key}/{entry.Name}";
                if (entry.Name.StartsWith('.') || IsLink(entry, key))
                {
                    continue;
                }

                if (entry is DirectoryInfo folder)
                {
                    pending.Push((folder, key));
                }
                else if (IsUploadedFile(key) && IsAccepted(key))
                {
                    yield return key;
                }
            }
        }
    }

    // Read whole before any of it is used, so that a file replaced meanwhile can't move it out of a half-read listing.
    private static IReadOnlyList<FileSystemInfo> Entries(DirectoryInfo directory)
    {
        try
        {
            return directory.GetFileSystemInfos("*", Everything);
        }
        catch (UnauthorizedAccessException exception)
        {
            // Its message names the path and nothing else, and an admin needs it to fix the permissions.
            throw new IOException($"The uploaded files can't be listed: {exception.Message}");
        }
    }

    private bool IsLink(FileSystemInfo entry, string key)
    {
        if (entry.LinkTarget is null)
        {
            return false;
        }

        logger.LogWarning("{Key} in the data folder is a symbolic link, so it is not in the backup", key);
        return true;
    }

    // The run reads each listed key through the store, which throws for one it refuses and so would fail every run.
    private bool IsAccepted(string key)
    {
        try
        {
            BlobKey.Check(key);
            return true;
        }
        catch (ArgumentException exception)
        {
            logger.LogWarning(exception, "{Key} has a name the file store refuses, so it is not in the backup", key);
            return false;
        }
    }

    // A page of keys at a time, and no connection is held while the caller reads the files of a page.
    private async IAsyncEnumerable<string> ListTableAsync([EnumeratorCancellation] CancellationToken cancellationToken)
    {
        await using var dataSource = NpgsqlDataSource.Create(configuration[BlobStoreServices.DB_CONNECTION]!);
        var last = "";
        List<string> page;
        do
        {
            page = await ReadPageAsync(dataSource, last, cancellationToken);
            foreach (var key in page.Where(key => IsUploadedFile(key) && IsAccepted(key)))
            {
                yield return key;
            }

            last = page.Count > 0 ? page[^1] : last;
        }
        while (page.Count == PAGE_SIZE);
    }

    private static async Task<List<string>> ReadPageAsync(NpgsqlDataSource dataSource, string last, CancellationToken cancellationToken)
    {
        await using var command = dataSource.CreateCommand(PAGE_SQL);
        command.Parameters.AddWithValue("last", last);
        command.Parameters.AddWithValue("folders", FolderNames);
        command.Parameters.AddWithValue("limit", PAGE_SIZE);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var keys = new List<string>();
        while (await reader.ReadAsync(cancellationToken))
        {
            keys.Add(reader.GetString(0));
        }

        return keys;
    }
}
