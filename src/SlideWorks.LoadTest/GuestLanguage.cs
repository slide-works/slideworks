using System.Diagnostics;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;

namespace SlideWorks.LoadTest;

// A guest's language under --languages, shared by the poll voter and the qa guest.
public static class GuestLanguage
{
    public const string NOT_OFFERED = "language: not offered";
    public const string FAILED = "language: failed";

    // Guest i reads in languages[i mod count]; null when no languages were given.
    public static string? Of(IReadOnlyList<string> languages, int index) => languages.Count == 0 ? null : languages[index % languages.Count];

    // The query a read or write carries: ?language=th, or nothing for the primary-only run.
    public static string Query(string? language) => language is null ? string.Empty : "?language=" + Uri.EscapeDataString(language);

    // Calls SetLanguage on a joined connection and times it. Null when the answer names the language asked for; otherwise the
    // error kind to count: not offered (no language, or another code), or failed (the call threw).
    public static async Task<string?> SetAsync(HubConnection hub, string code, string language, RunState state, CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        JsonElement answer;
        try
        {
            answer = await hub.InvokeAsync<JsonElement>("SetLanguage", code, language, ct);
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            state.RecordSetLanguage(Stopwatch.GetElapsedTime(started).TotalMilliseconds);
            return FAILED;
        }
        state.RecordSetLanguage(Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        return answer.ValueKind == JsonValueKind.Object
            && answer.TryGetProperty("language", out var chosen) && chosen.ValueKind == JsonValueKind.Object
            && chosen.TryGetProperty("code", out var got) && got.ValueKind == JsonValueKind.String && got.GetString() == language
            ? null
            : NOT_OFFERED;
    }

    // The guests that joined per language, in the order the languages were given; empty without --languages.
    public static IReadOnlyDictionary<string, int> Counts(LoadOptions options, RunState state)
    {
        var joined = state.GuestsByLanguage();
        return options.Languages.ToDictionary(code => code, code => joined.GetValueOrDefault(code), StringComparer.Ordinal);
    }

    // The SetLanguage p95, null without --languages or without samples.
    public static double? P95(LoadOptions options, RunState state) => options.Languages.Count == 0 ? null : Percentile.Of(state.SetLanguageMs, 95);

    // The two report lines under --languages; nothing without them.
    public static string Lines(IReadOnlyDictionary<string, int> guests, double? p95)
    {
        if (guests.Count == 0)
        {
            return string.Empty;
        }
        var ms = p95 is null ? "n/a" : p95.Value.ToString("F0", System.Globalization.CultureInfo.InvariantCulture);
        return $"languages    {Line(guests)}{Environment.NewLine}SetLanguage ms p95 {ms}{Environment.NewLine}";
    }

    // "en 334, th 333, ja 333" in the order the languages were given.
    public static string Line(IReadOnlyDictionary<string, int> guests) => string.Join(", ", guests.Select(g => $"{g.Key} {g.Value}"));
}
