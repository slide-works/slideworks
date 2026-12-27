namespace SlideWorks.WebApi.Features.Decks.Folders.Views;

// One of the caller's folders on the decks page. Folders belong to one person: no answer to anyone else carries them.
public sealed record DeckFolderView(string Id, string Name);
