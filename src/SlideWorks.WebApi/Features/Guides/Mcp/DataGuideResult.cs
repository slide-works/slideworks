namespace SlideWorks.WebApi.Features.Guides.Mcp;

// data_guide: { guide: "<markdown>" }, the text of src/contracts/data-guide.md. A wrapper object, because MCP clients
// refuse structured content that is a bare string or an array.
public sealed record DataGuideResult(string Guide);
