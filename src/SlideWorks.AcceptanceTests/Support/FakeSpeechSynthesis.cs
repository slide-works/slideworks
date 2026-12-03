using System.Text.Json;

namespace SlideWorks.AcceptanceTests.Support;

// A scripted speechSynthesis for the listening journeys (SW-885). Headless Chromium has no voices, so the guest's page gets
// this before any of its own script runs (AddInitScriptAsync, test code only): it offers the voices the journey gives,
// records each utterance it is asked to speak (text, lang, voiceURI) and ends it at once, or, while held, keeps the
// utterance speaking until Release so a journey can build a queue behind it.
public sealed class FakeSpeechSynthesis
{
    private const string SCRIPT = """
        (voices) => {
          const state = { spoken: [], held: false, current: null };
          const listeners = {};
          class Utterance {
            constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1; this.volume = 1; }
          }
          const fire = (u, name, extra) => {
            const handler = u['on' + name];
            if (handler) handler.call(u, Object.assign({ type: name }, extra));
          };
          const finish = () => {
            const u = state.current;
            state.current = null;
            if (u) fire(u, 'end');
          };
          const synth = {
            getVoices: () => voices.map((v) => ({ voiceURI: v.uri, name: v.name, lang: v.lang, localService: true, default: false })),
            speak: (u) => {
              if (u.text === '') return;
              state.spoken.push({ text: u.text, lang: u.lang, voice: u.voice ? u.voice.voiceURI : null });
              state.current = u;
              queueMicrotask(() => {
                if (state.current !== u) return;
                fire(u, 'start');
                if (!state.held) finish();
              });
            },
            cancel: () => { state.current = null; },
            addEventListener: (name, cb) => { (listeners[name] ||= []).push(cb); },
            removeEventListener: (name, cb) => { listeners[name] = (listeners[name] || []).filter((x) => x !== cb); },
            pause: () => {}, resume: () => {},
          };
          Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
          Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
          window.__fakeSpeech = {
            spoken: () => state.spoken.slice(),
            hold: () => { state.held = true; },
            release: () => { state.held = false; finish(); },
          };
        }
        """;

    private readonly IPage _page;

    private FakeSpeechSynthesis(IPage page) => _page = page;

    // One voice the fake offers: its id (voiceURI), display name and BCP 47 tag.
    public sealed record Voice(string Uri, string Name, string Lang);

    public static Voice ThaiVoice { get; } = new("fake-th", "Kanya", "th-TH");

    public static Voice EnglishVoice { get; } = new("fake-en", "Daniel", "en-GB");

    // Installs the fake in the page: call it before the page's first navigation. With no voices the phone has none.
    public static async Task<FakeSpeechSynthesis> InstallAsync(IPage page, params Voice[] voices)
    {
        var offered = voices.Select(v => new { uri = v.Uri, name = v.Name, lang = v.Lang });
        await page.AddInitScriptAsync($"({SCRIPT})({JsonSerializer.Serialize(offered)})");
        return new FakeSpeechSynthesis(page);
    }

    // What the page has been asked to speak, in order.
    public async Task<IReadOnlyList<Spoken>> SpokenAsync()
    {
        var json = await _page.EvaluateAsync<JsonElement>("() => window.__fakeSpeech.spoken()");
        return json.EnumerateArray()
            .Select(e => new Spoken(e.GetProperty("text").GetString()!, e.GetProperty("lang").GetString()!, e.GetProperty("voice").GetString()))
            .ToList();
    }

    // Waits, bounded by Playwright's timeout, until the page has been asked to speak at least this many utterances.
    public Task WaitForSpokenAsync(int count, float timeout) =>
        _page.WaitForFunctionAsync("(n) => window.__fakeSpeech.spoken().length >= n", count, new() { Timeout = timeout });

    // The next utterances start but do not end until Release.
    public Task HoldAsync() => _page.EvaluateAsync("() => window.__fakeSpeech.hold()");

    // Ends the utterance being held and lets the next ones end by themselves.
    public Task ReleaseAsync() => _page.EvaluateAsync("() => window.__fakeSpeech.release()");

    public sealed record Spoken(string Text, string Lang, string? Voice);
}
