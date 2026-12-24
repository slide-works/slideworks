namespace SlideWorks.WebApi.Features.Render.Server;

// The result of a server-drawn preview, and the PNG of each slide that was drawn.
public sealed record ServerPreviewDeckOutcome(ServerPreviewDeckResult Result, IReadOnlyList<byte[]> Images);
