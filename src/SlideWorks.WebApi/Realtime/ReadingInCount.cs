namespace SlideWorks.WebApi.Realtime;

// How many guests connected now read the deck in one language (SW-886 K11), and how many of them are listening with the
// voice on (0 to Count): on the wire {"code": "th", "count": 9, "listeners": 4}. Counts only, never who.
public sealed record ReadingInCount(string Code, int Count, int Listeners = 0);
