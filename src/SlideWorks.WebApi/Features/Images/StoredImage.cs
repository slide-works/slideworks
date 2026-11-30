namespace SlideWorks.WebApi.Features.Images;

// An image the caller may view: its content stream (the result disposes it), the type its row holds and its ETag.
public sealed record StoredImage(Stream Content, string ContentType, string ETag);
