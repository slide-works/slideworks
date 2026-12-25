using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a round of a question ran with (SW-10 C10), for an agent that reads an old round after the slide changed. Each
// type reads its own from the round's Shape. Written without a discriminator: the round already says its type.
[JsonDerivedType(typeof(Scales))]
[JsonDerivedType(typeof(Ranking))]
[JsonDerivedType(typeof(Points))]
public abstract record QuestionRoundSettings
{
    private QuestionRoundSettings()
    {
    }

    public sealed record Scales(int Min, int Max) : QuestionRoundSettings;

    public sealed record Ranking(RankingFind Find) : QuestionRoundSettings;

    public sealed record Points(PointsVoting Voting) : QuestionRoundSettings;
}
