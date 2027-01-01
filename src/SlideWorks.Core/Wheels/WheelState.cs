namespace SlideWorks.Core.Wheels;

// Who is on one wheel and who was picked (SW-623 C2). Off is in list order. Stays says the last pick is not taken off at
// the next spin. Before holds the names picked before the last one, newest first. Land is how far off the middle of its
// slice the last spin stops, in slices.
public sealed record WheelState(
    int Total,
    IReadOnlyList<WheelMark> Off,
    WheelPick? Last,
    bool Stays,
    IReadOnlyList<string> Before,
    double Land);
