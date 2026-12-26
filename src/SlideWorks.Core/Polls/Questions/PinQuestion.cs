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

    // An answer is one pin's x and y: x from the left, y from the top of the picture.
    public string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values) => PlaceDots.Check(values, 2);

    public QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers)
    {
        var pins = answers.Select(answer => (X: answer[0], Y: answer[1])).ToList();
        var dots = PlaceDots.Of(pins).Select(dot => new[] { dot.X, dot.Y, dot.Count }).ToList();
        return new QuestionResults.Pin(dots, BusiestOf(pins));
    }

    public bool HasRoom => false;

    public IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results) => null;

    // The ninth with the most pins, counted from the pins themselves and not from their dots, whose cells cross the lines
    // between the thirds. A tie takes the ninth that comes first in PinRegion. Null with no pins.
    private static QuestionResults.BusiestSpot? BusiestOf(IReadOnlyList<(int X, int Y)> pins)
        => pins
            .GroupBy(pin => (PinRegion)((ThirdOf(pin.Y) * 3) + ThirdOf(pin.X)))
            .OrderByDescending(region => region.Count())
            .ThenBy(region => region.Key)
            .Select(region => new QuestionResults.BusiestSpot(region.Key, region.Count()))
            .FirstOrDefault();

    // 0, 1 or 2 along one side of 0 to 1000. The lines fall between whole numbers (333 and 334, 666 and 667), and 1000 is
    // in the last third.
    private static int ThirdOf(int value) => Math.Min(value * 3 / 1000, 2);

    private static QuestionAsk.Picture PictureOf(JsonElement slots)
    {
        var picture = slots.GetProperty("image");
        return new(picture.GetProperty("image").GetString()!, picture.GetProperty("alt").GetString()!);
    }
}
