namespace SlideWorks.WebApi.Realtime.Presenting;

// Which phone is in control of a live presentation (D40, D41): the hub event "presentationControl", sent to
// present:{deckId}. ClientId and Name are null when no phone holds control; Name is the holder's display name.
public sealed record PresentationControl(string DeckId, string? ClientId, string? Name);
