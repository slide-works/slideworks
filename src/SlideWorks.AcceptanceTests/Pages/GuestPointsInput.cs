namespace SlideWorks.AcceptanceTests.Pages;

// The input of 100 points and quadratic votes on a guest's phone (SW-10), inside GuestQuestionCard. One member for every
// id in src/SlideWorks.Client/src/questions/guest/points/testIds.ts; add one there and here together.
public sealed class GuestPointsInput(IPage page)
{
    public ILocator Input => page.GetByTestId("points-input");

    // "35 points left", and its bar.
    public ILocator Left => page.GetByTestId("points-input-left");
    public ILocator Bar => page.GetByTestId("points-input-bar");

    // One of each per option, in written order.
    public ILocator Options => page.GetByTestId("points-input-option");
    public ILocator Fewer => page.GetByTestId("points-input-fewer");
    public ILocator Values => page.GetByTestId("points-input-value");
    public ILocator More => page.GetByTestId("points-input-more");

    // "costs 9", in quadratic voting.
    public ILocator Costs => page.GetByTestId("points-input-cost");

    // "Room 41", once the answer counts.
    public ILocator Rooms => page.GetByTestId("points-input-room");

    // What a screen reader hears after a tap.
    public ILocator Announce => page.GetByTestId("points-input-announce");
}
