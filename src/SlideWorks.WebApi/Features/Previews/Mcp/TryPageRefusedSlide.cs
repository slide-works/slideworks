namespace SlideWorks.WebApi.Features.Previews.Mcp;

// A slide that was refused, or could not be drawn.
public sealed record TryPageRefusedSlide(int Number, string Layout, string Error);
