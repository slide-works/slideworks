using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// Pin on image: a guest drops one pin on a picture, and the room sees where the pins gathered.
public sealed class PinQuestion : IQuestionType
{
    public const string LAYOUT = "pin";

    public string Layout => LAYOUT;

    public string? TextsSlot => null;

    public PollResults DefaultResults => PollResults.AfterClose;

    public IReadOnlyList<string> Texts(JsonElement slots) => [];

    public QuestionAsk Ask(JsonElement slots) => new QuestionAsk.Pin(PictureOf(slots));

    // A pin's place means something on one picture only.
    public string Shape(JsonElement slots) => $"{LAYOUT}:{PictureOf(slots).Image}";

    public QuestionRoundSettings? Settings(string shape)
        => shape.Split(':') is [LAYOUT, var image] ? new QuestionRoundSettings.Pin(image) : null;

    // TODO: the rule for a pin's values replaces this.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values)
        => throw new NotImplementedException("A pin is not checked yet.");

    // TODO: the dots and the busiest spot replace this.
    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
        => throw new NotImplementedException("Pins are not counted yet.");

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;

    private static QuestionAsk.Picture PictureOf(JsonElement slots)
    {
        var picture = slots.GetProperty("image");
        return new(picture.GetProperty("image").GetString()!, picture.GetProperty("alt").GetString()!);
    }
}
