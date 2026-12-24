using System.ComponentModel;
using System.Reflection;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Guides.Mcp;

// data_guide: how to aggregate raw data into a metric. The text is src/contracts/data-guide.md, embedded in
// this assembly and read once per process.
[McpServerToolType]
public sealed class DataGuideTool
{
    public const string TOOL = "data_guide";

    private static readonly Lazy<string> GUIDE = new(Read);

    [McpServerTool(Name = TOOL, ReadOnly = true)]
    [Description("Read this before you query or summarise data into a number, for example from a data lake, a warehouse or a spreadsheet, or define or review a metric, KPI or OKR. Returns a guide in Markdown: when to use a percentile, an average, a sum, a rate or a share over a threshold, what one row is, how to calculate it correctly and how to name it. Read chart_guide next to present the result.")]
    public Task<CallToolResult> DataGuide()
        => McpToolErrors.Run(() => Task.FromResult(new DataGuideResult(GUIDE.Value)));

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Guides.data-guide.md")
            ?? throw new InvalidOperationException("data-guide.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
