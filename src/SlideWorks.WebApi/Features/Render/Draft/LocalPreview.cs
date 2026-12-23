namespace SlideWorks.WebApi.Features.Render.Draft;

// What try_page hands an agent to make one preview on its own computer.
public sealed record LocalPreview(string TemplateRef, string TemplateName, string RenderUrl, int ExpiresInSeconds, string Folder, string Script);
