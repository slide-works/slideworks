namespace SlideWorks.Core.Polls.Quick;

// What a quick poll asks (SW-619 C1): the layout and slots a slide of its kind would have, whether the presenter typed any
// of the answer texts, and when the room sees the results.
public sealed record QuickContent(string Layout, string SlotsJson, bool Typed, PollResults Results);
