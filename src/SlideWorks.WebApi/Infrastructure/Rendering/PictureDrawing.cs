namespace SlideWorks.WebApi.Infrastructure.Rendering;

public sealed record PictureDrawing(string PictureJson, string? TemplateRef, int? TemplateVersion, string LookJson, IReadOnlyList<DrawFile> Files);
