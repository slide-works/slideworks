namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

internal static class MaxTokens
{
    private const int MINIMUM = 64;

    // About 4 times the input's tokens, at least 64. A character is counted as a token, which never undercounts.
    public static int For(string text) => Math.Max(MINIMUM, 4 * text.Length);
}
