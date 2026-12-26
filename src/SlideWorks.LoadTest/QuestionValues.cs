namespace SlideWorks.LoadTest;

// What a voter answers a question with (SW-10 C2): random values the app accepts for the round's "ask" and its number of
// texts. The tool doesn't reference the app, so the rules are written again here and the unit tests hold them to the app's
// own check.
public static class QuestionValues
{
    public const string SCALES = "scales";
    public const string RANKING = "ranking";
    public const string POINTS = "points";
    public const string GRID = "grid";
    public const string GUESS = "guess";
    public const string PIN = "pin";

    private const string QUADRATIC = "quadratic";

    private const int BUDGET = 100;
    private const int STEP = 5;

    // The most votes a quadratic answer tries to buy, one at a time; those the budget can't take are left out.
    private const int MOST_TRIES = 40;

    // A grid and a picture run from 0 to 1000 each way, and the app groups places in 50 cells a side (C2, C3). STRIDE and
    // OFFSET share no factor with the number of cells, so up to 2,500 guests each get a cell of their own for every idea.
    private const int CELLS = 50;
    private const int CELL = 1000 / CELLS;
    private const int STRIDE = 1009;
    private const int OFFSET = 313;

    // Why a run can't answer this round, or null when it can. A poll has no ask.
    public static string? Refusal(PollWire.Ask? ask, string pick) => ask switch
    {
        null => null,
        { Type: not (SCALES or RANKING or POINTS or GRID or GUESS or PIN) } => $"The tool can't answer a '{ask.Type}' question; it answers {SCALES}, {RANKING}, {POINTS}, {GRID}, {GUESS} and {PIN}.",
        _ when pick != PickChoice.RANDOM => "--pick is for a poll. A question is answered with random values (--seed).",
        _ => null,
    };

    // `guest` is the guest's position in the run: a grid and a pin give each guest cells of its own, which is the most the
    // app can have to send.
    public static IReadOnlyList<int> For(PollWire.Ask ask, int textCount, Random random, int guest = 0) => ask.Type switch
    {
        GRID => [.. Enumerable.Range(0, textCount).SelectMany(idea => Place(guest, idea, random))],
        GUESS => [(int)random.NextInt64(ask.Lowest, (long)ask.Highest + 1)],
        PIN => Place(guest, 0, random),
        SCALES => Scores(ask, textCount, random),
        RANKING => Order(textCount, random),
        POINTS => ask.Voting == QUADRATIC ? Votes(textCount, random) : Points(textCount, random),
        _ => throw new InvalidOperationException($"No answer for a '{ask.Type}' question."),
    };

    // A place somewhere inside this guest's cell for this idea.
    private static int[] Place(int guest, int idea, Random random)
    {
        var cell = (int)((((long)guest * STRIDE) + (idea * OFFSET)) % (CELLS * CELLS));
        return [(cell % CELLS * CELL) + random.Next(CELL), (cell / CELLS * CELL) + random.Next(CELL)];
    }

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
