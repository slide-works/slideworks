namespace SlideWorks.AcceptanceTests.Pages;

// The countdown on a guest's phone: the card on its own slide, the strip on any other, the chip held sideways. One member
// for every id of GUEST_COUNTDOWN_TEST_IDS in src/SlideWorks.Client/src/countdown/guest/testIds.ts; add one there and
// here together. All are absent without a countdown.
public sealed class GuestCountdown(IPage page)
{
    public ILocator Card => page.GetByTestId("guest-countdown-card");

    public ILocator Strip => page.GetByTestId("guest-countdown-strip");

    public ILocator Chip => page.GetByTestId("guest-countdown-chip");

    // The next three are in the card, the strip and the chip alike, and held sideways the hidden strip stands beside the
    // chip: give the one to look in.
    public static ILocator Label(ILocator part) => part.GetByTestId("guest-countdown-label");

    // "18:42", or "Time’s up" at zero.
    public static ILocator Time(ILocator part) => part.GetByTestId("guest-countdown-time");

    // "left", "Paused", "Last minute", "Starts when Sam Rivera does" or "Back to Sam Rivera".
    public static ILocator State(ILocator part) => part.GetByTestId("guest-countdown-state");

    public ILocator Bar => page.GetByTestId("guest-countdown-bar");

    // What a screen reader is told once: the warning and "Time’s up".
    public ILocator Announce => page.GetByTestId("guest-countdown-announce");
}
