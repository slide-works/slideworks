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
    public Task<CallToolResult> ImageGuide()
        => McpToolErrors.Run(() => Task.FromResult(new ImageGuideResult(GUIDE.Value)));

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Images.image-guide.md")
            ?? throw new InvalidOperationException("image-guide.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
