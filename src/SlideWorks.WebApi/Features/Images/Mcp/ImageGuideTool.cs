using System.ComponentModel;
using System.Reflection;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Images.Mcp;

// image_guide (C7): how an agent makes a chart or code picture that looks the same whoever makes it. The text is
// src/contracts/image-guide.md, embedded in this assembly and read once per process.
[McpServerToolType]
public sealed class ImageGuideTool
{
    public const string TOOL = "image_guide";

    private static readonly Lazy<string> GUIDE = new(Read);

    [McpServerTool(Name = TOOL, ReadOnly = true)]
    [Description("Read this before you make a slide that shows how a system fits together, who calls whom, counts by day and hour, what drove a change, or any other data or diagram. Use the code layout for code and the chart layout for a simple chart first; call this when they can't show all of it, or the template doesn't allow them. Call it without kind first, even when you know the kind, because only that guide says how to draw, check and place the picture. Left out kind: returns the guide in Markdown: which layout or which of the 14 picture kinds fits the question, the rules, the picture size for each image slot, how to draw, look at and upload the picture, and what to do when it is refused. With a kind: that kind's data fields and sample, and the script draw.mjs that draws it on your own computer. Save the script word for word: don't shorten it or write your own.")]
    public Task<CallToolResult> ImageGuide(
        PictureGuides pictures,
        [Description("The kind of picture to make: line, before-after, stacked, slope, heatmap, waterfall, small-multiples, architecture, sequence, browser, phones, trace, api or code. Returns that kind's guide and the script that draws it on your own computer. Left out, the general guide.")] string? kind = null,
        [Description("A deck you can edit, to draw with its look. Only with kind. Not together with template.")] string? deck = null,
        [Description("A template's ref, as list_templates gives it, to draw with its look. Only with kind. Left out with no deck, the default template.")] string? template = null,
        CancellationToken ct = default)
        => McpToolErrors.Run(async () =>
        {
            if (kind is null)
            {
                return new ImageGuideResult(GUIDE.Value);
            }
            var picture = await pictures.GuideAsync(kind, deck, template, ct);
            return new ImageGuideResult(picture.Guide, picture.Script, DrawScript.NAME, picture.ExpiresInSeconds);
        });

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Images.image-guide.md")
            ?? throw new InvalidOperationException("image-guide.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
