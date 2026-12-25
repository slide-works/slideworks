namespace SlideWorks.AcceptanceTests.Pages;

// A ranking's input on a guest's phone (SW-10), inside GuestQuestionCard. One member for every id in
// src/SlideWorks.Client/src/questions/guest/ranking/testIds.ts; add one there and here together.
public sealed class GuestRankingInput(IPage page)
{
    public ILocator List => page.GetByTestId("ranking-input");

    // One button per item, in written order.
    public ILocator Items => page.GetByTestId("ranking-input-item");

    // Each item's place, or its empty dashed circle.
    public ILocator Places => page.GetByTestId("ranking-input-place");

    // "Room: 2", once the answer counts.
    public ILocator Rooms => page.GetByTestId("ranking-input-room");

    // What a screen reader hears after a tap.
    public ILocator Announce => page.GetByTestId("ranking-input-announce");
}
