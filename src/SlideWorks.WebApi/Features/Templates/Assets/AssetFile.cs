namespace SlideWorks.WebApi.Features.Templates.Assets;

// A stored file of a template that the caller may read: its content stream (the result disposes it), the type its check
// gave it and its ETag.
public sealed record AssetFile(Stream Content, string ContentType, string ETag);
