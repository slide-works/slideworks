using SlideWorks.WebApi.Features.Pages.Views;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// One page's files and the folder a brief has the agent save them in. Owner is a display name, null on the reader's own.
public sealed record PageFolder(string Folder, string? Owner, IReadOnlyList<PageFileView> Files);
