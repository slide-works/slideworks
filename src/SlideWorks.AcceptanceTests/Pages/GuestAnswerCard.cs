namespace SlideWorks.AcceptanceTests.Pages;

// The phone's open-text card (OPEN_RESPONSE_TEST_IDS in src/openResponses/testIds.ts).
public sealed class GuestAnswerCard(IPage page)
{
    private ILocator Root => page.GetByTestId("open-response-answer-card");

    public ILocator Question => Root.GetByTestId("open-response-question");

    public ILocator Box => Root.GetByTestId("open-response-input");

    public ILocator Submit => Root.GetByTestId("open-response-submit");

    // The whole card: a closed one has no box, and shows what was typed and not sent as text.
    public ILocator Card => Root;

    public ILocator Mine => Root.GetByTestId("open-response-mine");

    public ILocator Room => Root.GetByTestId("open-response-room-entry");

    public ILocator Error => Root.GetByTestId("open-response-error");
}
