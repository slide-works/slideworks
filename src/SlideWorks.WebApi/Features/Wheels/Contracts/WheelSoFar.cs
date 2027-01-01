using System.ComponentModel.DataAnnotations;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Features.Wheels.Contracts;

// What the page holds of a wheel it spins on its own (SW-623 C6): what the last answer said. Picked is the part of Off that
// was picked, and Before is newest first. It comes from a browser, so nothing in it is trusted.
public sealed record WheelSoFar(
    [MaxLength(WheelSoFar.MOST_INDEXES)] IReadOnlyList<int> Off,
    [MaxLength(WheelSoFar.MOST_INDEXES)] IReadOnlyList<int> Picked,
    WheelPick? Last,
    IReadOnlyList<string> Before)
{
    public const int MOST_INDEXES = 5000;
}
