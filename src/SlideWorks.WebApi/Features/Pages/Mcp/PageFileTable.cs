using System.Globalization;
using System.Text;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// The "## Files" table of a brief. Pure: no I/O. A file's name is someone else's words, so every cell is escaped.
public static class PageFileTable
{
    public static string From(IReadOnlyList<PageFolder> folders)
    {
        var text = new StringBuilder("| path | id | owner | size | last changed |\n| --- | --- | --- | --- | --- |\n");
        foreach (var folder in folders)
        {
            foreach (var file in folder.Files)
            {
                text.Append($"| {Cell($"{folder.Folder}/{file.Name}")} | {file.Id} | {Cell(folder.Owner ?? "yours")} | {Size(file.Bytes)} | {Cell(file.Changed)} |\n");
            }
        }
        return text.ToString();
    }

    private static string Size(long bytes) => bytes switch
    {
        < 1024 => $"{bytes} B",
        < 1024 * 1024 => string.Create(CultureInfo.InvariantCulture, $"{bytes / 1024.0:0.#} KB"),
        _ => string.Create(CultureInfo.InvariantCulture, $"{bytes / (1024.0 * 1024):0.#} MB"),
    };

    private static string Cell(string value) => value.Replace("\\", "\\\\").Replace("|", "\\|").Replace("\r", " ").Replace("\n", " ");
}
