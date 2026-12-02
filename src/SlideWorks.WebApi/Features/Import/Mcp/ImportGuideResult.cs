namespace SlideWorks.WebApi.Features.Import.Mcp;

// import_guide: { guide: "<markdown>" }, the text of src/contracts/import-guide.md. A wrapper object, because MCP clients
// refuse structured content that is a bare string or an array.
public sealed record ImportGuideResult(string Guide);
