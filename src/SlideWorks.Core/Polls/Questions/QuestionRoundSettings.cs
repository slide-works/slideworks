using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a round of a question ran with (SW-10 C10), for an agent that reads an old round after the slide changed. Each
// type reads its own from the round's Shape. Written without a discriminator: the round already says its type.
[JsonDerivedType(typeof(Scales))]
[JsonDerivedType(typeof(Ranking))]
[JsonDerivedType(typeof(Points))]
[JsonDerivedType(typeof(Grid))]
[JsonDerivedType(typeof(Guess))]
[JsonDerivedType(typeof(Pin))]
public abstract record QuestionRoundSettings
{
    private QuestionRoundSettings()
    {
    }

    public sealed record Scales(int Min, int Max) : QuestionRoundSettings;

    public sealed record Ranking(RankingFind Find) : QuestionRoundSettings;

    public sealed record Points(PointsVoting Voting) : QuestionRoundSettings;

    // How many ideas were placed.
    public sealed record Grid(int Items) : QuestionRoundSettings;

    public sealed record Guess(int Lowest, int Highest) : QuestionRoundSettings;

    // The id of the picture the pins were dropped on.
    public sealed record Pin(string Image) : QuestionRoundSettings;
}
