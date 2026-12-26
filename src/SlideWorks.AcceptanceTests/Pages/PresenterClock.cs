using System.Globalization;
using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The time left in the presenter's panel and on the phone remote. One member for every id of PRESENTER_CLOCK_TEST_IDS in
// src/SlideWorks.Client/src/time/testIds.ts; add one there and here together. Both are absent without a limit.
public sealed class PresenterClock(IPage page)
{
    // "42 s left"
    public ILocator Left => page.GetByTestId("presenter-clock-left");

    // "Add 10 seconds"
    public ILocator Add => page.GetByTestId("presenter-clock-add");

    // The seconds the presenter shows now.
    public async Task<int> ReadSecondsAsync() =>
        int.Parse(Regex.Match(await Left.InnerTextAsync(), @"\d+").Value, CultureInfo.InvariantCulture);
}
