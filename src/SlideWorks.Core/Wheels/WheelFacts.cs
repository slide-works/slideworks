namespace SlideWorks.Core.Wheels;

// What a wheel slide's slots say (SW-623 C2): its entries in the slide's own order, and whether a pick stays on.
public sealed record WheelFacts(IReadOnlyList<string> Entries, bool Keeps);
