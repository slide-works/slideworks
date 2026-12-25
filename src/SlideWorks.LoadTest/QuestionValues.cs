namespace SlideWorks.LoadTest;

// What a voter answers a question with (SW-10 C2): random values the app accepts for the round's "ask" and its number of
// texts. The tool doesn't reference the app, so the rules are written again here and the unit tests hold them to the app's
// own check.
public static class QuestionValues
{
    public const string SCALES = "scales";
    public const string RANKING = "ranking";
    public const string POINTS = "points";

    private const string QUADRATIC = "quadratic";

    private const int BUDGET = 100;
    private const int STEP = 5;

    // The most votes a quadratic answer tries to buy, one at a time; those the budget can't take are left out.
    private const int MOST_TRIES = 40;

    // Why a run can't answer this round, or null when it can. A poll has no ask.
    public static string? Refusal(PollWire.Ask? ask, string pick) => ask switch
    {
        null => null,
        { Type: not (SCALES or RANKING or POINTS) } => $"The tool can't answer a '{ask.Type}' question; it answers {SCALES}, {RANKING} and {POINTS}.",
        _ when pick != PickChoice.RANDOM => "--pick is for a poll. A question is answered with random values (--seed).",
        _ => null,
    };

    public static IReadOnlyList<int> For(PollWire.Ask ask, int textCount, Random random) => ask.Type switch
    {
        SCALES => Scores(ask, textCount, random),
        RANKING => Order(textCount, random),
        POINTS => ask.Voting == QUADRATIC ? Votes(textCount, random) : Points(textCount, random),
        _ => throw new InvalidOperationException($"No answer for a '{ask.Type}' question."),
    };

    private static int[] Scores(PollWire.Ask ask, int textCount, Random random)
        => [.. Enumerable.Range(0, textCount).Select(_ => random.Next(ask.Min, ask.Max + 1))];

    // Every item once, first choice first.
    private static int[] Order(int textCount, Random random)
    {
        var items = Enumerable.Range(0, textCount).ToArray();
        random.Shuffle(items);
        return items;
    }

    // The 100 points handed out in fives.
    private static int[] Points(int textCount, Random random)
    {
        var points = new int[textCount];
        for (var i = 0; i < BUDGET / STEP; i++)
        {
            points[random.Next(textCount)] += STEP;
        }

        return points;
    }

    // Votes whose squares add up to at most 100. The first always fits, so there is at least one.
    private static int[] Votes(int textCount, Random random)
    {
        var votes = new int[textCount];
        var cost = 0;
        var tries = random.Next(1, MOST_TRIES + 1);
        for (var i = 0; i < tries; i++)
        {
            var option = random.Next(textCount);
            // One more vote on an option with v votes costs (v + 1)² − v².
            var next = (2 * votes[option]) + 1;
            if (cost + next <= BUDGET)
            {
                votes[option]++;
                cost += next;
            }
        }

        return votes;
    }
}
