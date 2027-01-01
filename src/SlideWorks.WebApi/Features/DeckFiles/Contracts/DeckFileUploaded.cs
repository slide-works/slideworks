namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// What PUT /api/deck-files/uploads/{token} answers once the bytes are stored.
public sealed record DeckFileUploaded(string File, string Name, int Version, string Size);
