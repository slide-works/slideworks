namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// The bytes of one version, with the name and type to send them as. The caller disposes the content stream.
public sealed record DeckFileContent(string Name, string ContentType, Stream Content);
