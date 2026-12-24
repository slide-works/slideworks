using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// upload_page_file: starts a one-time upload of a file for a page the caller owns or can edit. The bytes never pass through the model, and
// the file joins the page only when update_page names it.
[McpServerToolType]
public sealed class UploadPageFileTool
{
    [McpServerTool(Name = "upload_page_file")]
    [Description("Start the upload of one file, such as a script or a CSV, for a page you own or can edit: any type, up to 10 MB. Returns upload_url, a curl line to run and when the address expires. Run the curl line, one file after another: the address works once, and the upload answers { id, name, bytes, sha256, … }. The file isn't on the page yet: put that id in update_page's files, together with the ids of the files the page keeps.")]
    public Task<CallToolResult> UploadPageFile(
        IPageQueries queries,
        IPageFiles files,
        ICurrentActor actor,
        [Description("The page's `pg_…` id, or its short name as list_pages gives it.")] string page,
        [Description("The file's name on the page (up to 120 characters, no slashes), and the name curl reads on your side.")] string filename)
        => McpToolErrors.Run(async () =>
        {
            var target = await PageTarget.ResolveAsync(queries, actor, page, "upload_page_file");
            var link = await files.StartUploadAsync(actor, target.Id, filename);
            // curl reads {} and [] in the name of an uploaded file as a pattern unless told not to.
            var literal = filename.AsSpan().IndexOfAny("{}[]") >= 0 ? "-g " : "";
            return new UploadPageFileResult(link.Url, $"curl {literal}-T {ShellWord.From(filename)} \"{link.Url}\"", link.ExpiresLabel);
        });
}
