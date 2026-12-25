namespace SlideWorks.WebApi.Features.Previews.Mcp;

// What try_page tells the agent to do after a drawing.
public static class TryPageNext
{
    private const string REPLACED = "A newer preview of this page replaced this one.";
    private const string UNAVAILABLE = "The server couldn't draw the slides. Tell the person, and don't install a browser.";
    private const string BUSY = "The server is busy drawing other previews. Call try_page again in a minute.";
    private const string LINK = "give the person the link: only they can open it, and it works for 24 hours.";

    public static string From(bool replaced, PageSlidesStop stop, IReadOnlyList<int> attached, IReadOnlyList<int> notDrawn, int refused)
    {
        if (replaced)
        {
            return REPLACED;
        }
        return stop switch
        {
            PageSlidesStop.Unavailable => UNAVAILABLE,
            PageSlidesStop.Busy => BUSY,
            PageSlidesStop.OutOfTime => OutOfTime(attached, notDrawn),
            _ when attached.Count == 0 => "Fix what `refused` names, then call try_page again with every slide.",
            _ when refused > 0 => $"Fix what `refused` and `findings` name, then call try_page again with every slide: unchanged slides keep their pictures. Look at every picture, then {LINK}",
            _ => $"Look at every picture. Fix what `findings` name and call try_page again: unchanged slides keep their pictures. Then {LINK}",
        };
    }

    private static string OutOfTime(IReadOnlyList<int> attached, IReadOnlyList<int> notDrawn)
    {
        var left = $"{SlideNumbers.Words(notDrawn)} {(notDrawn.Count == 1 ? "wasn't" : "weren't")} drawn. Call try_page again with the same slides";
        if (attached.Count == 0)
        {
            return $"{left}.";
        }
        var are = attached.Count == 1 ? "is" : "are";
        return $"{SlideNumbers.Words(attached)} {are} attached. {left}: the finished ones are kept.";
    }
}
