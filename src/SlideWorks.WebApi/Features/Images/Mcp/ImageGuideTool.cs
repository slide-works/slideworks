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
    [Description("Read this before you make a picture of a chart or of a code sample for a slide. Returns the guide in Markdown: when the chart and bars layouts do the job without a picture, the picture size for each image slot, the palette colours, one complete script for a chart and one for code, and what to do with the picture.")]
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
