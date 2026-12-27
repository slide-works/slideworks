using System.Globalization;
using System.Text;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// The CSV download of one run's results, written as the translation log's is: UTF-8 with a BOM for spreadsheet apps, CRLF
// line ends, RFC 4180 quoting, and a leading apostrophe on a cell a spreadsheet would read as a formula. A name is what a
// guest typed. A ';' is quoted too: where it separates cells, what follows it would start a cell of its own. One row per
// person, in the order of the places, with three columns for each question: the option they picked, right or wrong, and the
// seconds they took, all empty without an answer. Accuracy adds the total time, as it ranks by it.
public static class QuizResultsCsv
{
    public static byte[] Write(QuizResults results)
    {
        var byTime = results.Scoring == QuizScoringMode.Accuracy;
        var header = new List<string> { "Place", "Name" };
        for (var i = 0; i < results.Questions.Count; i++)
        {
            var question = results.Questions[i];
            header.AddRange(
            [
                $"Q{i + 1}: {question.Question}",
                $"Q{i + 1} result (right answer: {question.Options[question.Correct - 1]})",
                $"Q{i + 1} seconds",
            ]);
        }
        header.Add("Points");
        if (byTime)
        {
            header.Add("Total seconds");
        }

        var text = new StringBuilder();
        Row(text, header);
        foreach (var person in results.People)
        {
            var cells = new List<string> { Number(person.Place), person.Name };
            for (var i = 0; i < person.Answers.Count; i++)
            {
                var answer = person.Answers[i];
                var result = answer.Right ? "right" : "wrong";
                cells.AddRange(answer is { Pick: { } pick, ElapsedMs: { } elapsed }
                    ? [results.Questions[i].Options[pick], result, Seconds(elapsed)]
                    : ["", "", ""]);
            }
            cells.Add(Number(person.Points));
            if (byTime)
            {
                cells.Add(Seconds(person.TimeMs));
            }
            Row(text, cells);
        }
        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(text.ToString())];
    }

    private static void Row(StringBuilder text, IEnumerable<string> cells) => text.AppendJoin(',', cells.Select(Cell)).Append("\r\n");

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);

    private static string Seconds(int milliseconds) => (milliseconds / 1000m).ToString("0.000", CultureInfo.InvariantCulture);

    private static string Cell(string value)
    {
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            value = "'" + value;
        }
        return value.IndexOfAny(['"', ',', ';', '\r', '\n']) >= 0 ? $"\"{value.Replace("\"", "\"\"", StringComparison.Ordinal)}\"" : value;
    }
}
