using System.Buffers;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Accounts.Profile;

// Photo files (D4), kept in the blob store (C3) under the key avatars/<userId>/<photoId>, which in a folder store is
// <SLIDEWORKS_DATA_PATH, default /data>/avatars/<userId>/<photoId>. Keys are built only from the server's own ids. An
// upload goes to a temp file under avatars/.uploads on this pod's disk and is put in the blob store once it is complete
// and checked, so a failed write leaves no blob behind. Removing a photo keeps its file.
[RegisterSingleton]
public class AvatarFiles(IConfiguration configuration, IBlobStore blobs)
{
    // 5 MB, the most a photo may weigh.
    public const long MAX_BYTES = 5 * 1024 * 1024;

    private const string DEFAULT_DATA_PATH = "/data";
    private const string AVATARS_FOLDER = "avatars";
    private const string TEMP_FOLDER = ".uploads";
    private const int BUFFER_SIZE = 81920;

    public static string KeyFor(Guid userId, string photoId) => $"{AVATARS_FOLDER}/{userId:D}/{CheckId(photoId)}";

    // Copies body to a new temp file, refusing it with PayloadTooLargeException once it passes MAX_BYTES. Returns the temp
    // file's path. The temp file is deleted if the copy fails.
    public async Task<string> WriteTempAsync(Stream body, CancellationToken cancellationToken)
    {
        var folder = Path.Combine(Root(), TEMP_FOLDER);
        Directory.CreateDirectory(folder);
        var temp = Path.Combine(folder, Guid.NewGuid().ToString("N"));
        var buffer = ArrayPool<byte>.Shared.Rent(BUFFER_SIZE);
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
                        throw new PayloadTooLargeException($"A photo may be at most {MAX_BYTES / (1024 * 1024)} MB");
                    }
                    await file.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                }
                await file.FlushAsync(cancellationToken);
                file.Flush(flushToDisk: true);
            }
            return temp;
        }
        catch
        {
            File.Delete(temp);
            throw;
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    // Puts a checked temp file in the blob store at the photo's key with its content type, and returns the key.
    public async Task<string> CommitAsync(string tempPath, Guid userId, string photoId, string contentType, CancellationToken cancellationToken)
    {
        var key = KeyFor(userId, photoId);
        await using var file = new FileStream(tempPath, FileMode.Open, FileAccess.Read, FileShare.Read, BUFFER_SIZE, useAsync: true);
        await blobs.PutAsync(key, file, contentType, cancellationToken);
        return key;
    }

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => blobs.DeleteAsync(key, cancellationToken);

    // The photo's content from its start, or null when there is no such blob. The caller disposes the stream.
    public Task<Stream?> OpenAsync(Guid userId, string photoId, CancellationToken cancellationToken)
        => blobs.OpenAtAsync(KeyFor(userId, photoId), 0, cancellationToken);

    private string Root()
        => Path.GetFullPath(Path.Combine(configuration[ImageStore.DATA_PATH_SETTING] is { Length: > 0 } dataPath ? dataPath : DEFAULT_DATA_PATH, AVATARS_FOLDER));

    private static string CheckId(string id)
    {
        if (id.Length == 0 || !id.All(char.IsAsciiLetterOrDigit))
        {
            throw new InvalidOperationException("Photo ids are server-generated base62.");
        }
        return id;
    }
}
