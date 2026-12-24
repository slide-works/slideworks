namespace SlideWorks.AcceptanceTests.Pages;

// The code layout inside one slide's frame (a player slide, a print section or a guest's slide): the window of code, its
// lit and dimmed lines, and the words that say which lines are lit.
public sealed class CodeSlide(ILocator slide)
{
    public ILocator Layout => slide.GetByTestId("layout-code");

    public ILocator Body => slide.GetByTestId("code-body");

    // The first window; an after window is Windows.Nth(1).
    public ILocator Window => slide.GetByTestId("code-window").First;

    public ILocator Windows => slide.GetByTestId("code-window");

    public ILocator Panel => slide.GetByTestId("code-panel");

    public ILocator AfterPanel => slide.GetByTestId("code-after-panel");

    // The code in plain words for a screen reader.
    public ILocator Text => slide.GetByTestId("code-text");

    // "Lines 2 to 3, lines 6 to 7": the lit lines in words, for a screen reader.
    public ILocator Focus => slide.GetByTestId("code-focus");

    public ILocator Lines => Window.GetByTestId("code-line");

    // What the first window shows now: the numbers of the lines lit, in order, and how many lines are dimmed.
    public async Task<CodeState> StateAsync()
    {
        var state = await Window.EvaluateAsync<System.Text.Json.JsonElement>(
            """
            w => ({
              lit: [...w.querySelectorAll('[data-testid="code-line"][data-lit]')].map(e => Number(e.getAttribute('data-line'))),
              dim: w.querySelectorAll('[data-testid="code-line"][data-dim]').length,
            })
            """);
        return new CodeState([.. state.GetProperty("lit").EnumerateArray().Select(n => n.GetInt32())], state.GetProperty("dim").GetInt32());
    }

    public sealed record CodeState(int[] Lit, int Dim);
}
