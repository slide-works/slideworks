using System.ComponentModel;
using System.Reflection;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Guides.Mcp;

// chart_guide: what to show and which chart to use, and how SlideWorks draws it. The text is src/contracts/chart-guide.md, embedded in
// this assembly and read once per process.
[McpServerToolType]
public sealed class ChartGuideTool
{
    public const string TOOL = "chart_guide";

    private static readonly Lazy<string> GUIDE = new(Read);

    [McpServerTool(Name = TOOL, ReadOnly = true)]
    [Description("Read this before you make, choose or review a chart, graph, dashboard or KPI, or put a number such as \"200 bugs\" on a slide. Returns a guide in Markdown: the period, yardstick and comparison every number needs, which chart answers which question and how SlideWorks draws it, what never to use, the display rules and a final check. If you still have to query or summarise the data, read data_guide first. For how to draw and upload a picture, call image_guide.")]
    public Task<CallToolResult> ChartGuide()
        => McpToolErrors.Run(() => Task.FromResult(new ChartGuideResult(GUIDE.Value)));

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Guides.chart-guide.md")
            ?? throw new InvalidOperationException("chart-guide.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
