namespace SlideWorks.Core.Wheels;

// An entry that is off the wheel (SW-623 C2): its place in the slide's list, its name, and whether being picked took it off.
public sealed record WheelMark(int Index, string Name, bool Picked);
