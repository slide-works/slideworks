namespace SlideWorks.WebApi.Realtime.Presenting;

// One wheel slide of the deck as a call read it: its id and facts, and the key clients know it by (SW-623 C1).
internal sealed record LiveWheel(DeckWheel Deck, string Key);
