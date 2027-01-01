using System.Text;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// TODO: the values of src/contracts/screens/deck-files.json, which the stubs answer. Goes when the store-backed services
// replace the stubs.
internal static class DeckFileSamples
{
    public const string FILE_ID = "df_3kLm9QpXa2Bz";

    public static readonly DeckFileView Worksheet = new(
        FILE_ID,
        "worksheet.pdf",
        "PDF",
        "1.2 MB",
        false,
        "One copy for each table.",
        [new DeckFileSlideView(Guid.Parse("6f1d2c3b-0000-4000-8000-000000000003"), 3)],
        2);

    public static readonly DeckFileDetail Detail = new(
        Worksheet,
        [
            new DeckFileVersionView(2, "1.2 MB", "Claude, for you", ActorKind.Agent, true, "2 min ago", true),
            new DeckFileVersionView(1, "1.1 MB", "Alex Chen", ActorKind.Person, false, "Yesterday", false),
        ]);

    public static DeckFileContent Content() => new("worksheet.pdf", "application/octet-stream", new MemoryStream(Encoding.UTF8.GetBytes("sample file")));
}
