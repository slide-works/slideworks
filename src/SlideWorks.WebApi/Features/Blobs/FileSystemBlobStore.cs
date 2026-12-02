namespace SlideWorks.WebApi.Features.Blobs;

// Blobs as files under one root folder, the layout today's image, template asset and avatar stores already write: a file's
// path is its key and its content is the blob's raw bytes, so a folder from before the blob store is read as it is. The
// file holds no content type; the rows that point at a blob keep it (as they always have), and Get reports the generic
// type. A put writes the whole file to a temporary name beside it and renames it into place in one step, so a failed put
// leaves the previous blob and a reader always sees one put's bytes whole. Temporary files left by a crashed process are
// named "*.<guid>.tmp".
public sealed class FileSystemBlobStore : IBlobStore
{
    public const string UNKNOWN_CONTENT_TYPE = "application/octet-stream";

    private const int BUFFER_SIZE = 81920;

    private readonly string _root;
    private readonly string _rootPrefix;

    public FileSystemBlobStore(string root)
    {
        // A trailing separator would double up in the containment prefix. The filesystem root ("/") keeps its own.
        _root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        _rootPrefix = Path.EndsInDirectorySeparator(_root) ? _root : _root + Path.DirectorySeparatorChar;
        Directory.CreateDirectory(_root);
    }

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        var path = PathFor(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = $"{path}.{Guid.NewGuid():N}{BlobKey.TEMP_SUFFIX}";
        try
        {
            long count;
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, BUFFER_SIZE, useAsync: true))
            {
                await content.CopyToAsync(file, BUFFER_SIZE, cancellationToken);
                count = file.Length;
            }

            File.Move(temp, path, overwrite: true);
            return count;
        }
        catch
        {
            TryDelete(temp);
            throw;
        }
    }

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken)
    {
        var file = Open(PathFor(key));
        return Task.FromResult(file is null ? null : new BlobContent(file, UNKNOWN_CONTENT_TYPE));
    }

    // Positioned at the offset, so the caller's first read is the byte asked for. An offset past the end is the empty rest.
    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(offset);
        var file = Open(PathFor(key));
        file?.Seek(Math.Min(offset, file.Length), SeekOrigin.Begin);
        return Task.FromResult<Stream?>(file);
    }

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
        => Task.FromResult(File.Exists(PathFor(key)));

    // A missing file (or folder) is nothing to delete. A reader that already opened the file keeps reading the bytes it has open.
    public Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            File.Delete(PathFor(key));
        }
        catch (DirectoryNotFoundException)
        {
            // No folder, so no file: nothing to delete. A file that is there but cannot be deleted throws.
        }

        return Task.CompletedTask;
    }

    private static FileStream? Open(string path)
    {
        try
        {
            return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, BUFFER_SIZE, useAsync: true);
        }
        catch (FileNotFoundException)
        {
            return null;
        }
        catch (DirectoryNotFoundException)
        {
            return null;
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // The put's own error is the one to report; a leftover temp file is harmless.
        }
    }

    private string PathFor(string key)
    {
        BlobKey.Check(key);

        var full = Path.GetFullPath(Path.Combine(_root, key));
        if (!full.StartsWith(_rootPrefix, StringComparison.Ordinal))
        {
            throw new ArgumentException($"'{key}' is not a valid blob key.", nameof(key));
        }

        var current = _root;
        foreach (var segment in key.Split('/'))
        {
            current = Path.Combine(current, segment);
            if (new FileInfo(current).LinkTarget is not null)
            {
                throw new ArgumentException($"'{key}' goes through a symbolic link.", nameof(key));
            }
        }

        return full;
    }
}
