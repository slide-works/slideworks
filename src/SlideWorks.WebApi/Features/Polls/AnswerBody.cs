using System.Text.Json;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Polls;

// The body of PUT /api/join/{code}/poll/answer (poll-answer.json "request", V5), read from the raw request body so that every
// failure gets V5's { "error": "…" } instead of a ProblemDetails or a quiet default: a missing revision must not become 0, a
// first answer. At most MAX_BYTES are read, as ImageStore counts an upload: a longer body is 413 and the rest is never read.
// Only the body's shape is checked here; the picks' rules (pick one, at most, unknown option, duplicate, none) and the
// values' (SW-10 C2) are IPollAnswers', which knows the slide. A body has picks or values, never both; with neither it is
// refused as a poll's, since only the round can say it is a question. Text is the free answer of a text or word-cloud poll:
// a string when it is there, whose own rules (OpenAnswers) are IPollAnswers' too. Unknown members are ignored. A list
// longer than any slide takes is refused before it is read, so it is never copied.
public static class AnswerBody
{
    public const string ROUND_REQUIRED = "round: required";
    public const string PICKS_REQUIRED = "picks: required";
    public const string REVISION_REQUIRED = "revision: required";
    public const string BODY_INVALID = "body: expected JSON { round, picks, revision }";
    public const string TOO_MANY_PICKS = "picks: at most 8";
    public const string VALUES_REQUIRED = "values: required";
    public const string PICKS_AND_VALUES = "body: send picks or values, not both";
    public const string TOO_MANY_VALUES = "values: at most 16";
    public const string TOO_LARGE = "body: at most 1024 bytes";

    // The largest body the answer route reads (413 above it). A real answer is under 100 bytes.
    public const int MAX_BYTES = 1024;

    // The poll layout's most options (LayoutCatalogue's poll slot, 2 to 8).
    public const int MAX_PICKS = 8;

    // The most values a question takes: a grid's eight items, each with an x and a y.
    public const int MAX_VALUES = 16;

    public static async Task<AnswerRequest> ReadAsync(Stream body)
    {
        var buffer = new byte[MAX_BYTES + 1];
        var length = 0;
        int read;
        while (length < buffer.Length && (read = await body.ReadAsync(buffer.AsMemory(length))) > 0)
        {
            length += read;
        }
        if (length > MAX_BYTES)
        {
            throw new PayloadTooLargeException(TOO_LARGE);
        }
        return Check(Parse(buffer.AsMemory(0, length)));
    }

    // The JSON, or the body's refusal when it is empty or isn't JSON.
    private static JsonElement Parse(ReadOnlyMemory<byte> utf8)
    {
        try
        {
            using var document = JsonDocument.Parse(utf8);
            return document.RootElement.Clone();
        }
        catch (JsonException)
        {
            throw new BadRequestException(BODY_INVALID);
        }
    }

    private static AnswerRequest Check(JsonElement body)
    {
        if (body.ValueKind != JsonValueKind.Object)
        {
            throw new BadRequestException(BODY_INVALID);
        }
        var round = Member(body, "round", ROUND_REQUIRED);
        var picks = Optional(body, "picks");
        var values = Optional(body, "values");
        if (picks is not null && values is not null)
        {
            throw new BadRequestException(PICKS_AND_VALUES);
        }
        var list = picks ?? values ?? throw new BadRequestException(PICKS_REQUIRED);
        var revision = Member(body, "revision", REVISION_REQUIRED);
        var text = Optional(body, "text");
        var (most, tooMany) = picks is null ? (MAX_VALUES, TOO_MANY_VALUES) : (MAX_PICKS, TOO_MANY_PICKS);
        if (list.ValueKind == JsonValueKind.Array && list.GetArrayLength() > most)
        {
            throw new BadRequestException(tooMany);
        }
        if (list.ValueKind != JsonValueKind.Array
            || list.EnumerateArray().Any(number => !IsWhole(number))
            || !IsWhole(revision))
        {
            throw new BadRequestException(BODY_INVALID);
        }
        IReadOnlyList<int> numbers = [.. list.EnumerateArray().Select(number => number.GetInt32())];
        return new AnswerRequest(Text(round), picks is null ? null : numbers, revision.GetInt32(), text is { } given ? Text(given) : null, picks is null ? numbers : null);
    }

    // The string, or the body's refusal when it isn't one. A lone surrogate escape is valid JSON but no text, and GetString throws.
    private static string Text(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.String)
        {
            throw new BadRequestException(BODY_INVALID);
        }
        try
        {
            return value.GetString()!;
        }
        catch (InvalidOperationException)
        {
            throw new BadRequestException(BODY_INVALID);
        }
    }

    // The member, or null when it is missing or null.
    private static JsonElement? Optional(JsonElement body, string name)
        => body.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null ? value : null;

    // The member, or the refusal when it is missing or null.
    private static JsonElement Member(JsonElement body, string name, string required)
        => Optional(body, name) ?? throw new BadRequestException(required);

    private static bool IsWhole(JsonElement value) => value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out _);
}
