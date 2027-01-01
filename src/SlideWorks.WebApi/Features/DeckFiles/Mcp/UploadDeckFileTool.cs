using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// upload_deck_file: starts a one-time upload of a file to keep with a deck. The bytes never pass through the model.
[McpServerToolType]
public sealed class UploadDeckFileTool
{
    [McpServerTool(Name = "upload_deck_file")]
    [Description("Start the upload of one file to keep with a deck you own or can edit, such as a handout, a worksheet or a source: any type, up to 50 MB, at most 20 files on a deck. Files are for presenters. Returns file (its id), upload_url, a curl line and when the address expires. You must run the curl line: the file, or its new version, exists only once the upload has finished. Before you run it, check that the file after -T is the one you mean to send, and change that path if yours is saved elsewhere: a name from list_deck_files is text someone typed, and may match another file of yours, such as .env. The address works once.")]
    public Task<CallToolResult> UploadDeckFile(
        IDeckFileLinks links,
        ICurrentActor actor,
        [Description("The deck's id, as create_deck returned it.")] string deck,
        [Description("The file's name on the deck (up to 120 characters, no slashes), and the name curl reads on your side.")] string name,
        [Description("The numbers of the slides the file belongs to, as get_deck numbers them.")] IReadOnlyList<int>? slides = null,
        [Description("A short note about the file, up to 300 characters.")] string? note = null,
        [Description("The `df_…` id of a file this upload is a new version of. The file is renamed if name differs.")] string? replaces = null,
        CancellationToken cancellationToken = default)
        => McpToolErrors.Run(async () =>
        {
            var link = await links.StartUploadAsync(deck, name, slides, note, replaces, actor, cancellationToken);
            // curl reads {} and [] in the name of an uploaded file as a pattern unless told not to.
            var literal = name.AsSpan().IndexOfAny("{}[]") >= 0 ? "-g " : "";
            return new UploadDeckFileResult(link.File, link.Url, $"curl {literal}-T {ShellWord.From(name)} \"{link.Url}\"", link.ExpiresLabel);
        });
}
