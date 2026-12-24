using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The body of a ranking slide by average place (SW-10, C7) inside one slide: pass the slide's locator, such as
// PlayerPage.Slide(3). It draws the question slide's own rows and has no ids of its own: a row's place, bar and value
// are QuestionSlide's, by the item's written position.
public sealed class RankingSlideBody(ILocator slide)
{
    // The rows in the order drawn, best first once there are results.
    public ILocator Items => slide.GetByTestId(new Regex("^question-slide-row-[0-9]+$"));
}
