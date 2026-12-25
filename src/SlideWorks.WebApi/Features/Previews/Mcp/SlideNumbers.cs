namespace SlideWorks.WebApi.Features.Previews.Mcp;

// "Slide 7", "Slides 7 and 8", "Slides 7 to 12" or "Slides 2, 4 to 6 and 9".
public static class SlideNumbers
{
    public static string Words(IReadOnlyList<int> ascending)
    {
        if (ascending.Count == 1)
        {
            return $"Slide {ascending[0]}";
        }

        var runs = new List<string>();
        var start = 0;
        for (var i = 1; i <= ascending.Count; i++)
        {
            if (i < ascending.Count && ascending[i] == ascending[i - 1] + 1)
            {
                continue;
            }
            // A run of three or more reads "4 to 6"; a shorter one is named number by number.
            if (i - start >= 3)
            {
                runs.Add($"{ascending[start]} to {ascending[i - 1]}");
            }
            else
            {
                runs.AddRange(ascending.Skip(start).Take(i - start).Select(number => $"{number}"));
            }
            start = i;
        }

        return runs.Count == 1
            ? $"Slides {runs[0]}"
            : $"Slides {string.Join(", ", runs.Take(runs.Count - 1))} and {runs[^1]}";
    }
}
