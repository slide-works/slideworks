namespace SlideWorks.WebApi.Features.Templates.Layouts;

// What the layout page found (client pages/LayoutRenderPage.tsx). NotChecked names the enum values no render shows, as
// "slot: value, value".
public sealed record LayoutMeasurement(IReadOnlyList<LayoutFinding> Findings, IReadOnlyList<string> NotChecked);
