namespace SlideWorks.WebApi.Features.Previews;

// One slide of a run. Number is 1-based. Refusal is why the check refused it, or null when it is to be drawn.
public sealed record SentSlide(int Number, string Layout, string Name, string? Notes, string? Refusal);
