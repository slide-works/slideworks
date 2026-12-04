namespace SlideWorks.AcceptanceTests.Pages;

// The subtitle strip under the slide on a guest's phone (SW-884 W1): the last two finals in the guest's language, the line
// still being spoken in grey, a "not translated" marker, what the strip says while subtitles aren't running, and Hide /
// Show subtitles. It is absent (count 0) while the speaker has subtitles off.
public sealed class SubtitleStrip(IPage page)
{
    public ILocator Root => page.GetByTestId("captions-guest-strip");

    // "Subtitles · translated from {language}", or "Subtitles"; absent while the strip is hidden.
    public ILocator Header => page.GetByTestId("captions-guest-header");

    // One per final line shown; tests tell them apart by text.
    public ILocator Lines => page.GetByTestId("captions-guest-line");

    // The line still being spoken, in grey; absent when there is none.
    public ILocator Partial => page.GetByTestId("captions-guest-partial");

    // The marker on a line the translator failed.
    public ILocator NotTranslated => page.GetByTestId("captions-guest-not-translated");

    // Caption debug: the text a translated line came from, beside it.
    public ILocator Sources => page.GetByTestId("captions-guest-source");

    // "{Name} paused subtitles": the speaker pressed Pause.
    public ILocator Paused => page.GetByTestId("captions-guest-paused");

    // "{Name}'s phone is reconnecting".
    public ILocator Reconnecting => page.GetByTestId("captions-guest-reconnecting");

    // "Subtitles paused": the speaker's phone left the app.
    public ILocator LeftApp => page.GetByTestId("captions-guest-left-app");

    // "Subtitles paused": control moved to another phone.
    public ILocator HandedOver => page.GetByTestId("captions-guest-handed-over");

    public ILocator Hide => page.GetByTestId("captions-guest-hide");

    public ILocator Show => page.GetByTestId("captions-guest-show");
}
