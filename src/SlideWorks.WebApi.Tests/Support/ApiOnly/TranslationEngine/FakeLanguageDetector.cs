using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// ILanguageDetector for tests (SW-943 K2b): settable per text and recording. A text with no language set gets the hint
// back, as the real one does when unsure; Set fixes the code detected for one exact text. Every call is kept in Calls,
// in order. Add it with FakeLanguageDetector.AddTo. The app is shared by a fixture's tests, so each test uses texts of
// its own or calls Reset.
public sealed class FakeLanguageDetector : ILanguageDetector
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, string> _detected = new(StringComparer.Ordinal);
    private readonly List<(string Text, string Hint)> _calls = [];

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeLanguageDetector>().AddSingleton<ILanguageDetector>(provider => provider.GetRequiredService<FakeLanguageDetector>());

    public IReadOnlyList<(string Text, string Hint)> Calls
    {
        get
        {
            lock (_gate)
            {
                return [.. _calls];
            }
        }
    }

    public void Set(string text, string code)
    {
        lock (_gate)
        {
            _detected[text] = code;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _detected.Clear();
            _calls.Clear();
        }
    }

    public string Detect(string text, string hint)
    {
        lock (_gate)
        {
            _calls.Add((text, hint));
            return _detected.GetValueOrDefault(text, hint);
        }
    }
}
