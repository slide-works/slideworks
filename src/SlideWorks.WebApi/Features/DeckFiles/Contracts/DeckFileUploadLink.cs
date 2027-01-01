namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// A one-time upload address for a file: the file's id (which exists once the upload has finished), the absolute address and
// how long it stays open, in words.
public sealed record DeckFileUploadLink(string File, string Url, string ExpiresLabel);
