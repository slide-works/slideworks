using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Templates.Assets;
using SlideWorks.WebApi.Features.Templates.Data;

namespace SlideWorks.WebApi.Tests.Support;

// What a test host has stored, whatever blob store it runs on. Upload staging is always this host's own disk (a temp
// folder under the data path); the stored blobs are in the folder, in Postgres or in S3. A blob store has no listing, so
// where the store is not a folder the files of a template are the rows of it whose blob exists, so a refusal test asks
// TemplateBlobExistsAsync for the key it knows instead.
public static class StoredFiles
{
    public static string DataPath(IServiceProvider services) => services.GetRequiredService<IConfiguration>()[ImageStore.DATA_PATH_SETTING]!;

    public static bool InFolder(IServiceProvider services) => services.GetRequiredService<IBlobStore>() is FileSystemBlobStore;

    public static async Task<byte[]> ReadAsync(IServiceProvider services, string key)
    {
        await using var content = (await services.GetRequiredService<IBlobStore>().GetAsync(key, CancellationToken.None)).ShouldNotBeNull().Content;
        using var copy = new MemoryStream();
        await content.CopyToAsync(copy);
        return copy.ToArray();
    }

    // The key a template's file has for these bytes: its content hash, as the store names it.
    public static string TemplateKeyOf(string template, byte[] bytes)
        => TemplateAssetStore.KeyFor(template, Convert.ToHexStringLower(SHA256.HashData(bytes))[..TemplateAsset.ID_LENGTH]);

    // Asked of the blob store itself, by the known key, so a blob with no row is seen too (TemplateFilesAsync lists rows).
    public static Task<bool> TemplateBlobExistsAsync(IServiceProvider services, string template, byte[] bytes)
        => services.GetRequiredService<IBlobStore>().ExistsAsync(TemplateKeyOf(template, bytes), CancellationToken.None);

    public static async Task<IReadOnlyList<string>> TemplateFilesAsync(IServiceProvider services, string template)
    {
        if (InFolder(services))
        {
            var folder = Path.Combine(DataPath(services), "templates", template);
            return Directory.Exists(folder) ? [.. Directory.GetFiles(folder).Select(Path.GetFileName).OfType<string>()] : [];
        }
        await using var scope = services.CreateAsyncScope();
        var ids = await scope.ServiceProvider.GetRequiredService<AppDbContext>().TemplateAssets.AsNoTracking()
            .Where(a => a.TemplateId == template).Select(a => a.Id).ToListAsync();
        var blobs = services.GetRequiredService<IBlobStore>();
        var present = new List<string>();
        foreach (var id in ids)
        {
            if (await blobs.ExistsAsync($"templates/{template}/{id}", CancellationToken.None))
            {
                present.Add(id);
            }
        }
        return present;
    }

    public static IReadOnlyList<string> TemplateTempFiles(IServiceProvider services)
    {
        var folder = Path.Combine(DataPath(services), "templates", ".uploads");
        return Directory.Exists(folder) ? Directory.GetFiles(folder) : [];
    }
}
