using System.Text;
using SlideWorks.Core.Captions;

namespace SlideWorks.WebApi.Features.TranslationEngine.Cleanup;

// The prompts for the cleanup model: a style guide for the system message, and the slide, hints, recent talk and the line
// to clean for the user message.
public static class CleanupPrompt
{
    public const string SYSTEM = """
        You clean up one line of live speech-to-text from a talk, before it is translated.
        Rules:
        - Keep code identifiers, API names, CLI commands and file names exactly as written (for example getElementById, kubectl).
        - Proper nouns and product names take their usual capitals (Google Chrome). Common words stay lowercase.
        - Write technical terms in English. In Thai, transliterate only words that are normally written in Thai (ลิงก์, เคส, อัพเกรด, โปรแกรมเมอร์).
        - Thai: no spaces between words, a space between Thai and Latin words, spaces only between sentences or at clear pauses.
        - English: a capital at the start of a sentence, and full stops, question marks and commas as needed.
        - Use the slide lines and the corrections to fix terms the speech-to-text heard wrongly. A correction reads "heard => meant".
        - Remove fillers, stutters, false starts and self-corrections.
        - Fix minor grammar only. Never reword, add or translate.
        - If the line is noise or has no speech, return empty text.
        Output only JSON of the form {"text": "<the cleaned line>"}, with no commentary.
        """;

    public static string User(string text, string lang, IReadOnlyList<string> slideLines, IReadOnlyList<string> recentFinals, IReadOnlyList<DeckCorrection> corrections)
    {
        var builder = new StringBuilder();
        if (slideLines.Count > 0)
        {
            builder.AppendLine("Slide lines:");
            foreach (var line in slideLines)
            {
                builder.Append("- ").AppendLine(line);
            }
        }
        if (corrections.Count > 0)
        {
            builder.AppendLine("Corrections:");
            foreach (var correction in corrections)
            {
                builder.Append("- ").Append(correction.Heard).Append(" => ").AppendLine(correction.Meant);
            }
        }
        if (recentFinals.Count > 0)
        {
            builder.AppendLine("Recent lines, oldest first:");
            foreach (var line in recentFinals)
            {
                builder.Append("- ").AppendLine(line);
            }
        }
        builder.Append("Language: ").AppendLine(lang);
        builder.AppendLine("Line to clean:");
        builder.Append(text);
        return builder.ToString();
    }
}
