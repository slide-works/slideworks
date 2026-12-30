namespace SlideWorks.WebApi.Infrastructure.Rendering;

// A custom layout to draw and measure as its review page does: SubjectJson is what the layout page reads, the draft's
// manifest and files and the layout's review view. The layout itself need not be stored.
public sealed record LayoutDrawing(string TemplateId, string SubjectJson);
