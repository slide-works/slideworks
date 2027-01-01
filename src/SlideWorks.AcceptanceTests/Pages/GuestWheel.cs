namespace SlideWorks.AcceptanceTests.Pages;

// The wheel on a guest's phone: the card under a wheel slide, and what a screen reader is told. One member for every id
// of GUEST_WHEEL_TEST_IDS in src/SlideWorks.Client/src/wheel/guest/testIds.ts; add one there and here together. All are
// absent without a wheel.
public sealed class GuestWheel(IPage page)
{
    public ILocator Card => page.GetByTestId("guest-wheel-card");

    // The slide's headline before and during a spin, "Picked" after it.
    public ILocator Label => page.GetByTestId("guest-wheel-label");

    // "Not spun yet", "Spinning…" or the picked entry.
    public ILocator State => page.GetByTestId("guest-wheel-state");

    // "Sam Rivera spins the wheel", "Before: Ploy, Ben" or "The first pick"; absent while it spins.
    public ILocator Note => page.GetByTestId("guest-wheel-note");

    // "Picked: Noor", said once as the wheel stops.
    public ILocator Announce => page.GetByTestId("guest-wheel-announce");
}
