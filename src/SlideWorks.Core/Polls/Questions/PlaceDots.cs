namespace SlideWorks.Core.Polls.Questions;

// Places on a square that runs from 0 to 1000 each way, which is how a grid and a picture are answered (SW-10 C2), and the
// dots they add up to: places grouped in 50 cells a side, so that a room of any size sends a bounded list (C3).
internal static class PlaceDots
{
    private const int FAR_END = 1000;
    private const int CELLS = 50;
    private const int CELL = FAR_END / CELLS;

    // The first rule the values break when a place or several are wanted: that many numbers, each on the square.
    public static string? Check(IReadOnlyList<int> values, int expected)
    {
        if (values.Count != expected)
        {
            return $"values: expected {expected} numbers";
        }

        for (var i = 0; i < values.Count; i++)
        {
            if (values[i] is < 0 or > FAR_END)
            {
                return $"values[{i}]: must be 0 to {FAR_END}";
            }
        }

        return null;
    }

    // One dot per cell that has a place in it: the middle of the cell and how many are there, ordered by x and then y, so
    // that the order the answers came in doesn't show.
    public static IEnumerable<(int X, int Y, int Count)> Of(IEnumerable<(int X, int Y)> places)
        => places
            .GroupBy(place => (X: CellOf(place.X), Y: CellOf(place.Y)))
            .OrderBy(cell => cell.Key.X)
            .ThenBy(cell => cell.Key.Y)
            .Select(cell => (MiddleOf(cell.Key.X), MiddleOf(cell.Key.Y), cell.Count()));

    // The far end belongs to the last cell.
    private static int CellOf(int value) => Math.Min(value / CELL, CELLS - 1);

    private static int MiddleOf(int cell) => (cell * CELL) + (CELL / 2);
}
