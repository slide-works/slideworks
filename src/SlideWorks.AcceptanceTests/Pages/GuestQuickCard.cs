namespace SlideWorks.AcceptanceTests.Pages;

// The quick poll's card on a guest's phone (SW-619), inside GuestPage.Activity. One member for every id in
// src/SlideWorks.Client/src/quickPolls/guest/testIds.ts; add one there and here together. Per-option members take the
// option's 0-based position, the same index as an answer's picks; a star's takes its value.
public sealed class GuestQuickCard(IPage page)
{
    public ILocator Choice => page.GetByTestId("quick-card-choice");

    public ILocator Rating => page.GetByTestId("quick-card-rating");

    public ILocator Number => page.GetByTestId("quick-card-number");

    public ILocator Cloud => page.GetByTestId("quick-card-cloud");

    public ILocator Text => page.GetByTestId("quick-card-text");

    // Inside Cloud or Text is that slide's own card (src/openResponses/testIds.ts), one of the two on screen: its
    // question, its boxes (three for words, one for a text), its Send and what this phone has stored.
    public ILocator OpenQuestion => Cloud.Or(Text).GetByTestId("open-response-question");

    public ILocator OpenInputs => Cloud.Or(Text).GetByTestId("open-response-input");

    public ILocator OpenSubmit => Cloud.Or(Text).GetByTestId("open-response-submit");

    // Why a send failed; absent when nothing failed.
    public ILocator OpenError => page.GetByTestId("open-response-error");

    public ILocator OpenMine => Cloud.Or(Text).GetByTestId("open-response-mine");

    public ILocator Kind => page.GetByTestId("quick-card-kind");

    public ILocator Round => page.GetByTestId("quick-card-round");

    public ILocator Question => page.GetByTestId("quick-card-question");

    public ILocator Options => page.GetByTestId("quick-card-options");

    public ILocator Ends => page.GetByTestId("quick-card-ends");

    public ILocator Input => page.GetByTestId("quick-card-input");

    public ILocator Range => page.GetByTestId("quick-card-range");

    public ILocator Send => page.GetByTestId("quick-card-send");

    public ILocator Change => page.GetByTestId("quick-card-change");

    public ILocator Sending => page.GetByTestId("quick-card-sending");

    public ILocator Sent => page.GetByTestId("quick-card-sent");

    public ILocator Results => page.GetByTestId("quick-card-results");

    public ILocator Answered => page.GetByTestId("quick-card-answered");

    public ILocator State => page.GetByTestId("quick-card-state");

    public ILocator Queued => page.GetByTestId("quick-card-queued");

    public ILocator Conflict => page.GetByTestId("quick-card-conflict");

    public ILocator SendIt => page.GetByTestId("quick-card-send-it");

    public ILocator Clear => page.GetByTestId("quick-card-clear");

    public ILocator Failed => page.GetByTestId("quick-card-failed");

    public ILocator SendAgain => page.GetByTestId("quick-card-send-again");

    public ILocator NoAnswer => page.GetByTestId("quick-card-no-answer");

    public ILocator JoinedLate => page.GetByTestId("quick-card-joined-late");

    public ILocator Privacy => page.GetByTestId("quick-card-privacy");

    public ILocator Option(int position) => page.GetByTestId($"quick-card-option-{position}");

    public ILocator Percent(int position) => page.GetByTestId($"quick-card-percent-{position}");

    public ILocator You(int position) => page.GetByTestId($"quick-card-you-{position}");

    public ILocator Star(int value) => page.GetByTestId($"quick-card-star-{value}");
}
