using System.ComponentModel;
using System.Text;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// get_page_file: one file of a page the caller can see. A short text file is the text content itself; any other comes by the
// curl line only. SlideWorks asks nothing before the agent runs a file (D12). The contents are never logged.
[McpServerToolType]
public sealed class GetPageFileTool
{
    private const int TEXT_MAX = 50_000;

    [McpServerTool(Name = "get_page_file", ReadOnly = true)]
    [Description("Read one file that comes with a page, by its id. A text file of up to 50,000 characters is the text of the answer. Any other file comes by curl only. The structured result has the path to save it at, its sha256, and a curl line that saves an exact copy: prefer it to retyping the file, and compare the sha256.")]
    public Task<CallToolResult> GetPageFile(
        IPageFiles files,
        AppDbContext db,
        ICurrentActor actor,
        IPublicUrls urls,
        [Description("The file's `pf_…` id, as get_page, try_page or get_playbook lists it.")] string file,
        CancellationToken ct = default)
        => McpToolErrors.RunWithText(async () =>
        {
            var content = await files.OpenAsync(actor, file, ct);
            await using var stream = content.Content;
            var page = content.Page
                ?? throw new BadRequestException("That file isn't saved to a page yet. Save it with update_page, giving files.");
            var view = content.File;
            var owner = await db.Users.AsNoTracking().Where(u => u.Id == page.OwnerId).Select(u => u.Name).SingleAsync(ct);
            var link = await files.StartDownloadAsync(actor, view.Id);
            var path = $"{page.ShortName}/{view.Name}";
            var curl = $"curl --create-dirs -o {ShellWord.From(path)} \"{link.Url}\"";
            var result = new GetPageFileResult(
                view.Id, path, page.ShortName, owner, view.Changed, view.Bytes, view.Sha256, curl, link.ExpiresLabel, PageUrls.Editor(urls, page.Id));

            if (!view.IsText)
            {
                return (CurlOnly("isn't text", curl), result);
            }

            // UTF-8 takes at most 3 bytes for each character of a string, so a longer file is too long without being read.
            if (view.Bytes <= TEXT_MAX * 3)
            {
                using var buffer = new MemoryStream();
                await stream.CopyToAsync(buffer, ct);
                var text = Encoding.UTF8.GetString(buffer.ToArray());
                if (text.Length <= TEXT_MAX)
                {
                    return (text, result);
                }
            }

            return (CurlOnly("is over 50,000 characters", curl), result);
        });

    private static string CurlOnly(string why, string curl) => $"This file {why}, so it comes by curl only. Run:\n\n{curl}";
}
