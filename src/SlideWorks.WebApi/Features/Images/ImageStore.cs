using System.Buffers;
using System.Collections.Concurrent;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Images;

// Image files (D14), kept in the blob store (C3) under the key images/<deckId>/<imageId>, which in a folder store is
// <SLIDEWORKS_DATA_PATH, default /data>/images/<deckId>/<imageId>. Keys are built only from the server's own ids, never
// from an image's name or anything else a client sends. An upload is written to a temp file under images/.uploads on this
// pod's disk first and put into the blob store only once it is complete and checked, so a failed write leaves no blob behind.
[RegisterSingleton]
public class ImageStore(IConfiguration configuration, IBlobStore blobs)
{
    // 10 MB, the most an image may weigh (K11).
    public const long MAX_BYTES = 10 * 1024 * 1024;

    public const string DATA_PATH_SETTING = "SLIDEWORKS_DATA_PATH";

    private const string DEFAULT_DATA_PATH = "/data";
    private const string IMAGES_FOLDER = "images";
    private const string TEMP_FOLDER = ".uploads";
    private const int BUFFER_SIZE = 81920;

    // The temp files a request owns right now, by file name: from the moment it is made until the request has moved it
    // into place or deleted it (ReleaseTemp). One process serves a data folder, so memory is enough. ImageSweeper leaves
    // these alone however old they look: a slow request body can take longer than its grace to arrive. A file left by a
    // process that has since stopped is in no registry, so it is swept by age.
    private readonly ConcurrentDictionary<string, byte> _writing = new(StringComparer.Ordinal);

    // The image ids with an upload in flight, counted, so ImageSweeper never deletes the row of one whose token expired
    // while its body was arriving.
    private readonly Dictionary<string, int> _uploading = new(StringComparer.Ordinal);

    // The blob key of the image's file once its upload has completed.
    public static string KeyFor(string deckId, string imageId) => RelativePathFor(CheckId(deckId), CheckId(imageId));

    // The path stored on the image row, relative to the data folder.
    public static string RelativePathFor(string deckId, string imageId) => $"{IMAGES_FOLDER}/{deckId}/{imageId}";

    // The folder holding temp files of uploads in progress. It may not exist yet.
    public string TempFolderPath() => Path.Combine(ImagesRoot(), TEMP_FOLDER);

    // Whether a request owns the temp file with this name right now.
    public bool IsWriting(string tempFileName) => _writing.ContainsKey(tempFileName);

    // Whether an upload for this image is in flight right now.
    public bool IsUploading(string imageId)
    {
        lock (_uploading)
        {
            return _uploading.ContainsKey(imageId);
        }
    }

    // Marks an upload of this image as in flight until the returned scope is disposed.
    public IDisposable BeginUpload(string imageId)
    {
        lock (_uploading)
        {
            _uploading[imageId] = _uploading.GetValueOrDefault(imageId) + 1;
        }
        return new UploadScope(this, imageId);
    }

    // Hands a temp file back once the request has moved it into place or deleted it, so the sweeper may look at the name again.
    public void ReleaseTemp(string tempPath) => _writing.TryRemove(Path.GetFileName(tempPath), out _);

    // Copies body to a new temp file, refusing it with PayloadTooLargeException once it passes MAX_BYTES. Returns the
    // temp file's path and its size. The temp file is deleted if the copy fails; otherwise it stays registered as owned
    // until the caller passes it to ReleaseTemp.
    public async Task<(string Path, long Size)> WriteTempAsync(Stream body, CancellationToken cancellationToken)
    {
        var folder = TempFolderPath();
        Directory.CreateDirectory(folder);
        var name = Guid.NewGuid().ToString("N");
        var temp = Path.Combine(folder, name);
        _writing[name] = 0;
        var buffer = ArrayPool<byte>.Shared.Rent(BUFFER_SIZE);
        var written = false;
        try
        {
            long size = 0;
            await using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, BUFFER_SIZE, useAsync: true))
            {
                int read;
                while ((read = await body.ReadAsync(buffer.AsMemory(0, BUFFER_SIZE), cancellationToken)) > 0)
                {
                    size += read;
                    if (size > MAX_BYTES)
                    {
                        throw new PayloadTooLargeException(TooLargeMessage);
                    }
                    await file.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                }
                // On disk before the rename, so a power loss can't leave a short file behind an upload marked complete.
                await file.FlushAsync(cancellationToken);
                file.Flush(flushToDisk: true);
            }
            written = true;
            return (temp, size);
        }
        catch
        {
            File.Delete(temp);
            throw;
        }
        finally
        {
            // A failed write hands the name back even if deleting the file failed; a good one keeps it until ReleaseTemp.
            if (!written)
            {
                _writing.TryRemove(name, out _);
            }
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    public static string TooLargeMessage => $"An image may be at most {MAX_BYTES / (1024 * 1024)} MB";

    // The first bytes of a file, enough for ImageTypes.Matches.
    public static async Task<byte[]> HeaderOfAsync(string path, CancellationToken cancellationToken)
    {
        var header = new byte[ImageTypes.HEADER_LENGTH];
        await using var file = File.OpenRead(path);
        var length = await file.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, cancellationToken);
        return header[..length];
    }

    // Puts a checked temp file in the blob store at the image's key with its content type, and returns the key.
    public async Task<string> CommitAsync(string tempPath, string deckId, string imageId, string contentType, CancellationToken cancellationToken)
    {
        var key = KeyFor(deckId, imageId);
        await using var file = new FileStream(tempPath, FileMode.Open, FileAccess.Read, FileShare.Read, BUFFER_SIZE, useAsync: true);
        await blobs.PutAsync(key, file, contentType, cancellationToken);
        return key;
    }

    private void EndUpload(string imageId)
    {
        lock (_uploading)
        {
            if (_uploading[imageId] == 1)
            {
                _uploading.Remove(imageId);
            }
            else
            {
                _uploading[imageId]--;
            }
        }
    }

    private sealed class UploadScope(ImageStore store, string imageId) : IDisposable
    {
        private int _disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0)
            {
                store.EndUpload(imageId);
            }
        }
    }

    private string ImagesRoot()
        => Path.GetFullPath(Path.Combine(configuration[DATA_PATH_SETTING] is { Length: > 0 } dataPath ? dataPath : DEFAULT_DATA_PATH, IMAGES_FOLDER));

    // Deck and image ids are base62, plus the "img_" prefix on an image id. Anything else never names a folder or file.
    private static string CheckId(string id)
    {
        if (id.Length == 0 || !id.All(c => char.IsAsciiLetterOrDigit(c) || c == '_'))
        {
            throw new InvalidOperationException("Image and deck ids are server-generated base62.");
        }
        return id;
    }
}
