namespace SlideWorks.AcceptanceTests.Pages;

// The presenter window's subtitles chip (SW-884 W2): live with the languages and whose phone, paused, the phone left the
// app, or offline. Absent (count 0) while subtitles are off or the deck isn't live.
public sealed class CaptionsChip(IPage page)
{
    // Carries data-state (live, paused, reconnecting) and the full words as its accessible name.
    public ILocator Root => page.GetByTestId("captions-cc-chip");

    // The words, shown only on a wide window; read the chip's aria-label on a narrower one.
    public ILocator State => page.GetByTestId("captions-cc-chip-state");
}
