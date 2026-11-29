using System.ComponentModel;
using System.Reflection;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Import.Mcp;

// import_guide: the guide an agent follows to bring an existing deck in. The text is src/contracts/import-guide.md,
// embedded in this assembly and read once per process.
[McpServerToolType]
public sealed class ImportGuideTool
{
    public const string TOOL = "import_guide";

    private static readonly Lazy<string> GUIDE = new(Read);

    [McpServerTool(Name = TOOL, ReadOnly = true)]
    [Description("Read this before you bring an existing deck into SlideWorks, such as a PowerPoint (.pptx or .potx) or an HTML deck. Returns the import guide in Markdown: how to take the file apart, which tools to call and in what order, what goes in a custom template and what goes on slides, how to check the result, and the import report to give the person. You need a shell and the file itself to follow it.")]
    public Task<CallToolResult> ImportGuide()
        => McpToolErrors.Run(() => Task.FromResult(new ImportGuideResult(GUIDE.Value)));

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Import.import-guide.md")
            ?? throw new InvalidOperationException("import-guide.md is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
