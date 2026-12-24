namespace SlideWorks.WebApi.Features.Guides.Mcp;

// chart_guide: { guide: "<markdown>" }, the text of src/contracts/chart-guide.md. A wrapper object, because MCP clients
// refuse structured content that is a bare string or an array.
public sealed record ChartGuideResult(string Guide);
