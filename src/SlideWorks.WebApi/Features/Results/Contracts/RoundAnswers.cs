using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Results.Contracts;

// What the room said in a round (K2): totals and texts, never who sent them. "kind" is written first. A thing the presenter
// hid is in no list, only in a Hidden count.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(Choices), "choices")]
[JsonDerivedType(typeof(Scales), "scales")]
[JsonDerivedType(typeof(Ranking), "ranking")]
[JsonDerivedType(typeof(Points), "points")]
[JsonDerivedType(typeof(Guess), "guess")]
[JsonDerivedType(typeof(Grid), "grid")]
[JsonDerivedType(typeof(Pin), "pin")]
[JsonDerivedType(typeof(WordList), "words")]
[JsonDerivedType(typeof(Texts), "texts")]
[JsonDerivedType(typeof(Quiz), "quiz")]
[JsonDerivedType(typeof(Asked), "questions")]
public abstract record RoundAnswers
{
    private RoundAnswers()
    {
    }

    // In the slide's order.
    public sealed record Choices(IReadOnlyList<Option> Options) : RoundAnswers;

    public sealed record Option(string Text, int Count);

    // In the slide's order. An average is null when nobody answered it, here and below.
    public sealed record Scales(int Min, int Max, IReadOnlyList<ScaleRow> Rows) : RoundAnswers;

    public sealed record ScaleRow(string Text, decimal? Average);

    // The room's order, best first.
    public sealed record Ranking(RankingBy Find, IReadOnlyList<RankedRow> Rows) : RoundAnswers;

    public sealed record RankedRow(string Text, decimal? Average);

    [JsonConverter(typeof(JsonStringEnumConverter<RankingBy>))]
    public enum RankingBy
    {
        [JsonStringEnumMemberName("average")]
        Average,

        [JsonStringEnumMemberName("winner")]
        Winner,
    }

    // Most first.
    public sealed record Points(PointsVoting Voting, IReadOnlyList<PointsRow> Rows) : RoundAnswers;

    public sealed record PointsRow(string Text, decimal? Average, int Total);

    // Real is the number the room was shown, left off when none was kept.
    public sealed record Guess(
        int Lowest,
        int Highest,
        IReadOnlyList<QuestionResults.GuessBin> Bins,
        int? Middle,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Real = null) : RoundAnswers;

    // X and Y are each axis's low and high labels. An item's place is 0 to 1000, x from the left, y from the bottom.
    public sealed record Grid(IReadOnlyList<string> X, IReadOnlyList<string> Y, IReadOnlyList<GridItem> Items) : RoundAnswers;

    public sealed record GridItem(string Text, int? X, int? Y);

    // A dot is [x, y, count], y from the top. Busiest is null when nobody dropped a pin.
    public sealed record Pin(
        string Image,
        string Alt,
        IReadOnlyList<IReadOnlyList<int>> Dots,
        QuestionResults.BusiestSpot? Busiest) : RoundAnswers;

    // Most first. Total and Hidden count different words.
    public sealed record WordList(IReadOnlyList<PollWord> Words, int Total, int Hidden) : RoundAnswers;

    // The first answers only: ITalkAnswers pages through the rest.
    public sealed record Texts(IReadOnlyList<TalkAnswer> Answers, int Total, int Hidden) : RoundAnswers;

    // Places are the first three, and empty when nobody has a point.
    public sealed record Quiz(IReadOnlyList<QuizPlace> Places, IReadOnlyList<QuizTotals> Questions) : RoundAnswers;

    public sealed record QuizPlace(int Place, string Name, int Points);

    public sealed record QuizTotals(int Number, string Question, IReadOnlyList<Option> Options, int Answered);

    // The Q&A, most votes first, then the lower number.
    public sealed record Asked(IReadOnlyList<AskedItem> Items, int Total, int Hidden) : RoundAnswers;

    public sealed record AskedItem(string Text, int Votes, bool Answered);
}
