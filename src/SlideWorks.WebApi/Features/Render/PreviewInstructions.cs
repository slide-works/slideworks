using System.Reflection;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Render;

// Fills in preview_deck's instructions (L7, R2) from the embedded PreviewInstructions.md. When a picture is attached for
// every slide, the agent only has to look at them. For the slides without one, the other half of the file says how to
// screenshot their render URLs in headless Chromium (D21).
[RegisterSingleton]
public class PreviewInstructions
{
    // The Playwright the agent installs, pinned to the version the repo uses (src/SlideWorks.Client/package.json and
    // the WebApi's Microsoft.Playwright), so the commands behave the same on every machine.
    public const string PLAYWRIGHT_VERSION = "1.62.0";
    public const int WIDTH = 1920;
    public const int HEIGHT = 1080;
    // The page settles either way (L7, amended): data-ready when the slide is drawn, data-error with the text drawn on the
    // page. The screenshot never waits on a page that will never be ready.
    public const string WAIT_FOR = "[data-ready=true], [data-error]";
    // The CLI waits forever by default; a minute covers a cold browser and the slide's fonts and images.
    public const int TIMEOUT_MS = 60000;

    // The file's two halves: every slide has a picture, or some have none.
    private const string NO_PICTURE_MARK = "<!-- when a slide has no picture -->\n";

    private readonly string[] _templates = Read().ReplaceLineEndings("\n").Split(NO_PICTURE_MARK);

    // renderUrl holds the literal {slide}; the loop puts $n there. pictured is how many of the slides, from the first, have
    // a picture attached. The script and the loop draw only the rest: 1..N as $(seq 1 N), anything else as a list.
    public string Fill(string renderUrl, IReadOnlyList<int> slides, int pictured, string playerUrl, TimeSpan expiresIn, string? languageName = null)
    {
        var missing = slides.Skip(pictured).ToList();
        var consecutive = missing.Select((n, i) => n == i + 1).All(x => x);
        var numbers = consecutive ? $"$(seq 1 {missing.Count})" : string.Join(' ', missing);
        var loop = $"for n in {numbers}; do npx -y playwright@{PLAYWRIGHT_VERSION} screenshot --viewport-size={WIDTH},{HEIGHT} --wait-for-selector=\"{WAIT_FOR}\" --timeout={TIMEOUT_MS} \"{renderUrl.Replace("{slide}", "$n")}\" slide-$n.png; done";
        return _templates[missing.Count == 0 ? 0 : 1]
            .Replace("{{pictures}}", Pictures(slides.Count, pictured, missing))
            .Replace("{{those}}", pictured == 0 ? "the slides" : "those slides")
            .Replace("{{language}}", languageName is null ? "" : $" These URLs draw the slides in {languageName}; lines without a current translation show in the primary language.")
            .Replace("{{version}}", PLAYWRIGHT_VERSION)
            .Replace("{{minor}}", PLAYWRIGHT_VERSION[..PLAYWRIGHT_VERSION.LastIndexOf('.')])
            .Replace("{{timeout_seconds}}", (TIMEOUT_MS / 1000).ToString())
            .Replace("{{width}}", WIDTH.ToString())
            .Replace("{{height}}", HEIGHT.ToString())
            .Replace("{{loop}}", loop)
            .Replace("{{url}}", renderUrl)
            .Replace("{{wait}}", WAIT_FOR)
            .Replace("{{timeout_ms}}", TIMEOUT_MS.ToString())
            .Replace("{{list}}", string.Join(", ", missing))
            .Replace("{{minutes}}", ((int)expiresIn.TotalMinutes).ToString())
            .Replace("{{player_url}}", playerUrl);
    }

    private static string Pictures(int slides, int pictured, List<int> missing)
    {
        if (slides == 0)
        {
            return "The deck has no slides yet.";
        }
        if (missing.Count == 0)
        {
            return "A picture of every slide is attached to this result, so you don't need a browser: don't install one and don't screenshot anything.";
        }
        var attached = pictured == 1 ? "attached picture" : $"{pictured} attached pictures";
        return pictured == 0
            ? "No pictures came with this result."
            : $"Look at the {attached} (`images_included`). These slides have none: {string.Join(", ", missing)}.";
    }

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Render.PreviewInstructions.md")
            ?? throw new InvalidOperationException("PreviewInstructions.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
