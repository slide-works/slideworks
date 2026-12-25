using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a guest needs to know to answer a question, besides its texts (SW-10 C5): "ask" on the activity and the
// presenter's view. "type" is written first and says which case it is. A poll has none.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(Scales), "scales")]
[JsonDerivedType(typeof(Ranking), "ranking")]
[JsonDerivedType(typeof(Points), "points")]
[JsonDerivedType(typeof(Grid), "grid")]
[JsonDerivedType(typeof(Guess), "guess")]
[JsonDerivedType(typeof(Pin), "pin")]
public abstract record QuestionAsk
{
    private QuestionAsk()
    {
    }

    // Each statement is scored from Min to Max. A label names an end, or is null.
    public sealed record Scales(int Min, int Max, string? MinLabel, string? MaxLabel) : QuestionAsk;

    public sealed record Ranking(RankingFind Find) : QuestionAsk;

    public sealed record Points(PointsVoting Voting) : QuestionAsk;

    // The labels of each axis, the low end first.
    public sealed record Grid(IReadOnlyList<string> X, IReadOnlyList<string> Y) : QuestionAsk
    {
        // By value: an edit is told from none by comparing asks, and lists compare by reference.
        public bool Equals(Grid? other) => other is not null && X.SequenceEqual(other.X) && Y.SequenceEqual(other.Y);

        public override int GetHashCode() => HashCode.Combine(X.Count, X.FirstOrDefault(), Y.FirstOrDefault());
    }

    public sealed record Guess(int Lowest, int Highest) : QuestionAsk;

    public sealed record Pin(Picture Image) : QuestionAsk;

    // An image slot's value: the image's id and what it shows.
    public sealed record Picture(string Image, string Alt);
}
