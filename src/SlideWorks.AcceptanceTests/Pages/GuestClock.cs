using System.Globalization;
using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The clock on a guest's card. One member for every id of GUEST_CLOCK_TEST_IDS in
// src/SlideWorks.Client/src/time/testIds.ts; add one there and here together. All are absent without a limit.
public sealed class GuestClock(IPage page)
{
    public ILocator Root => page.GetByTestId("guest-clock");

    // "42 s"
    public ILocator Seconds => page.GetByTestId("guest-clock-seconds");

    // The bar that empties.
    public ILocator Bar => page.GetByTestId("guest-clock-bar");

    // "10 seconds left", announced once to screen readers.
    public ILocator Announce => page.GetByTestId("guest-clock-announce");

    // The line for an answer that arrived after time ran out.
    public ILocator Late => page.GetByTestId("guest-clock-late");

    // The offline line while a clock runs.
    public ILocator Offline => page.GetByTestId("guest-clock-offline");

    // The seconds the card shows now.
    public async Task<int> ReadSecondsAsync() =>
        int.Parse(Regex.Match(await Seconds.InnerTextAsync(), @"\d+").Value, CultureInfo.InvariantCulture);
}
