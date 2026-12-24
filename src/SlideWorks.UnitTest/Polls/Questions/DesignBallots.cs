namespace SlideWorks.UnitTest.Polls.Questions;

// The design's 38 ballots over: Slow test runs, Flaky deploys, Unclear tickets, Too many meetings, Old laptops.
internal static class DesignBallots
{
    public static IReadOnlyList<int[]> All() =>
    [
        .. Enumerable.Repeat<int[]>([0, 1, 2, 3, 4], 13),
        .. Enumerable.Repeat<int[]>([3, 1, 2, 0, 4], 11),
        .. Enumerable.Repeat<int[]>([2, 1, 3, 0, 4], 8),
        .. Enumerable.Repeat<int[]>([1, 2, 0, 3, 4], 6),
    ];
}
