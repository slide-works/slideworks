namespace SlideWorks.Core.Wheels;

// The entry the wheel stopped on, or will (SW-623 C2).
public sealed record WheelPick(int Index, string Name);
