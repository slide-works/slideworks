namespace SlideWorks.WebApi.Features.Images.Mcp;

// image_guide: the Markdown guide. A wrapper object, because MCP clients refuse structured content that is not an object.
public sealed record ImageGuideResult(string Guide);
