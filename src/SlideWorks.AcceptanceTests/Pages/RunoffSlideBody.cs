namespace SlideWorks.AcceptanceTests.Pages;

// A run-off's columns inside one slide: pass the slide's locator, such as PlayerPage.Slide(4). One member for every id
// in src/SlideWorks.Client/src/questions/slides/ranking/runoff/testIds.ts; add one there and here together. A column
// takes its count's 1-based number, an item also the text's 0-based written position.
public sealed class RunoffSlideBody(ILocator slide)
{
    public ILocator Columns => slide.GetByTestId("runoff-slide");

    public ILocator Column(int count) => slide.GetByTestId($"runoff-slide-column-{count}");

    // "First choices", "Count 2" or "Last count"
    public ILocator Heading(int count) => Column(count).GetByTestId("runoff-slide-heading");

    public ILocator Item(int count, int position) => slide.GetByTestId($"runoff-slide-item-{count}-{position}");

    public ILocator Name(int count, int position) => Item(count, position).GetByTestId("runoff-slide-name");

    // " · out", " · leads" or " · wins"
    public ILocator Mark(int count, int position) => Item(count, position).GetByTestId("runoff-slide-mark");

    public ILocator Votes(int count, int position) => Item(count, position).GetByTestId("runoff-slide-votes");

    public ILocator Bar(int count, int position) => Item(count, position).GetByTestId("runoff-slide-bar");

    // "Counts 2 to 4 aren’t shown."
    public ILocator Skipped => slide.GetByTestId("runoff-slide-skipped");
}
