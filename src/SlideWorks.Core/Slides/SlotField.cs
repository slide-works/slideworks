namespace SlideWorks.Core.Slides;

// One named slot of a layout or of an object inside a slot. The names are frozen (plan section 4).
public sealed record SlotField(string Name, ISlotType Type, bool Required, string? Description = null)
{
    // An optional field the sample item of LayoutCapacity carries all the same, because a rule of the layout asks for it.
    public bool InSample { get; init; }
}
