namespace SlideWorks.WebApi.Infrastructure.Rendering;

// One unsaved slide to draw: all the slides as sent, the number of the one to draw, the image names that exist, and the
// files only that slide names. TemplateVersion 0 is a built-in template, as the draft page takes it.
public sealed record DraftSlideDrawing(
    string TemplateRef,
    int TemplateVersion,
    string Title,
    string SlidesJson,
    int Number,
    IReadOnlyList<string> ImageNames,
    IReadOnlyList<DrawFile> Files);
