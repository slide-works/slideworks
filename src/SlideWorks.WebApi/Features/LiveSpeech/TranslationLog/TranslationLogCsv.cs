using System.Globalization;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Csv;

namespace SlideWorks.WebApi.Features.LiveSpeech.TranslationLog;

// The CSV download of one talk (SW-1462 C4, D13), written by CsvText: one row per line and four columns per language (text,
// outcome, model, translate ms). A null, and a language the line didn't go to, are empty cells. Enums are camelCase, as on
// the wire.
public static class TranslationLogCsv
{
    private static readonly string[] LINE_COLUMNS = ["seq", "at", "slide", "heard_lang", "heard", "cleaned", "revised", "cleanup_outcome"];

    public static byte[] Write(TranslationLogTalkView talk)
    {
        var header = new List<string?>(LINE_COLUMNS);
        foreach (var lang in talk.Languages)
        {
            header.AddRange([lang, $"{lang}_outcome", $"{lang}_model", $"{lang}_ms"]);
        }
        var rows = new List<List<string?>> { header };
        foreach (var line in talk.Lines)
        {
            var cells = new List<string?>
            {
                Number(line.Seq), line.At, Number(line.Slide), line.HeardLang, line.Heard, line.Cleaned, line.Revised,
                line.CleanupOutcome is { } outcome ? Word(outcome) : null,
            };
            foreach (var lang in talk.Languages)
            {
                var delivery = line.Deliveries.FirstOrDefault(d => d.Lang == lang);
                cells.AddRange(delivery == null
                    ? [null, null, null, null]
                    : [delivery.Text, Word(delivery.Outcome), delivery.Model, Number(delivery.TranslateMs)]);
            }
            rows.Add(cells);
        }
        return CsvText.Write(rows);
    }

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);

    private static string Word<T>(T value) where T : struct, Enum => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());
}
