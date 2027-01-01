namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// The body of PUT /api/decks/{id}/files/{file}. A member left out stays; an empty note clears it.
public sealed record DeckFileChange(string? Name = null, string? Note = null);
