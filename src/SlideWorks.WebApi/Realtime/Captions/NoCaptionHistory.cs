using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// TODO: the real in-memory history replaces this; until then nothing is kept and a joining guest gets no catch-up lines.
[RegisterSingleton(For = typeof(ICaptionHistory))]
public sealed class NoCaptionHistory : ICaptionHistory
{
    public void Add(CaptionLine line)
    {
    }

    public IReadOnlyList<CaptionLine> Recent(string deckId, string group) => [];
}
