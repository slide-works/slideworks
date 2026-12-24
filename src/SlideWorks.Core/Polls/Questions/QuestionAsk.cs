using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a guest needs to know to answer a question, besides its texts (SW-10 C5): "ask" on the activity and the
// presenter's view. "type" is written first and says which case it is. A poll has none.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(Scales), "scales")]
[JsonDerivedType(typeof(Ranking), "ranking")]
[JsonDerivedType(typeof(Points), "points")]
public abstract record QuestionAsk
{
    private QuestionAsk()
    {
    }

    // Each statement is scored from Min to Max. A label names an end, or is null.
    public sealed record Scales(int Min, int Max, string? MinLabel, string? MaxLabel) : QuestionAsk;

    public sealed record Ranking(RankingFind Find) : QuestionAsk;

    public sealed record Points(PointsVoting Voting) : QuestionAsk;
}
