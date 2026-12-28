namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// A custom layout to draw and measure, whole, because a layout that was never uploaded is in no other row.
public sealed record LayoutWork(string TemplateId, string SubjectJson) : DrawWork(DrawLane.Preview);
