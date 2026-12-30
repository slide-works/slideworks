namespace SlideWorks.WebApi.Features.Templates.Layouts;

// One thing that keeps a layout from being approved, as its review page lists it. Check is drawn, safeArea or contrast;
// Render the render it was found in: sample, dark or maximum. Element is a class of the layout or the start of a text,
// null when the render could not be measured. Only a safe-area finding has a Box.
public sealed record LayoutFinding(string Check, string Render, string? Element, LayoutBox? Box, string Message);
