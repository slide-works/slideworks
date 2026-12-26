namespace SlideWorks.AcceptanceTests.Pages;

// The open-text slide on the big screen (OpenTextLayout), inside one slide: pass the slide's locator.
public sealed class OpenTextSlide(ILocator slide)
{
    public ILocator Question => slide.GetByTestId("open-text-headline");

    public ILocator Body => slide.GetByTestId("open-text-body");

    public ILocator Answers => Body.GetByTestId("open-text-answer");

    public ILocator Text => Body.GetByTestId("open-text-text");
}
