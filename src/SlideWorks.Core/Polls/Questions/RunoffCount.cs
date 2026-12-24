namespace SlideWorks.Core.Polls.Questions;

// The run-off of a ranking (SW-10 C3): each ballot counts for its highest item still in, and items go out until one has
// more than half the ballots. Whole numbers only.
internal static class RunoffCount
{
    // The counts, and every item best first: the winner, the others still in by their last votes, then those out, latest
    // first. Level items, still in or out together, go by average place, then written order. ballots must not be empty,
    // each ranks every item once, and placeSums holds each item's places added up: the smaller, the better average.
    public static (QuestionResults.RunoffResult Result, IReadOnlyList<int> Order) Count(
        IReadOnlyList<IReadOnlyList<int>> ballots, IReadOnlyList<long> placeSums)
    {
        var items = Enumerable.Range(0, placeSums.Count).ToList();
        var stillIn = items.Select(_ => true).ToArray();
        var counts = new List<QuestionResults.RunoffStep>();
        var gone = new List<int>();
        var tie = false;

        // Every count but the last puts at least one item out, and one item left holds every ballot, so this ends.
        while (true)
        {
            var votes = VotesOf(ballots, stillIn);
            var left = items.Where(item => stillIn[item]).ToList();

            // Stable, so items level on votes and places stay in written order.
            var byVotes = left.OrderByDescending(item => votes[item]).ThenBy(item => placeSums[item]).ToList();
            var leader = byVotes[0];
            var won = (long)votes[leader]!.Value * 2 > ballots.Count;
            var outNow = won ? [] : left.Where(item => votes[item] == 0).ToList();
            if (!won && outNow.Count == 0)
            {
                var fewest = left.Where(item => votes[item] == votes[byVotes[^1]]).ToList();
                tie |= fewest.Count > 1;

                // The worse average place is the larger sum of places; then the one written later.
                outNow.Add(fewest.OrderByDescending(item => placeSums[item]).ThenByDescending(item => item).First());
            }

            counts.Add(new QuestionResults.RunoffStep(votes, outNow));
            if (won)
            {
                return (new QuestionResults.RunoffResult(counts, leader, tie), [.. byVotes, .. gone]);
            }

            outNow.ForEach(item => stillIn[item] = false);
            gone.InsertRange(0, outNow.OrderBy(item => placeSums[item]));
        }
    }

    // One vote per ballot, for its highest item still in; null for an item that is out.
    private static int?[] VotesOf(IReadOnlyList<IReadOnlyList<int>> ballots, bool[] stillIn)
    {
        var votes = stillIn.Select(isIn => isIn ? 0 : (int?)null).ToArray();
        foreach (var ballot in ballots)
        {
            var choice = 0;
            while (!stillIn[ballot[choice]])
            {
                choice++;
            }

            votes[ballot[choice]]++;
        }

        return votes;
    }
}
