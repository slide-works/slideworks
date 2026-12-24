namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// One picture, with the names of the files it uses.
public sealed record PictureWork(Guid OwnerId, string PictureJson, string? TemplateRef, int? TemplateVersion, string LookJson, IReadOnlyList<string> FileNames) : DrawWork(DrawLane.Preview);
