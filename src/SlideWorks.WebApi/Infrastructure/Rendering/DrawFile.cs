namespace SlideWorks.WebApi.Infrastructure.Rendering;

// A file a draft page needs, opened only when it is drawn. The caller of OpenAsync disposes the stream.
public sealed record DrawFile(string Name, string ContentType, Func<CancellationToken, Task<Stream>> OpenAsync);
