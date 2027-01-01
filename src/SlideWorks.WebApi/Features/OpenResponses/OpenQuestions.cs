using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The word cloud or open question asked at a slide, by the deck and the slide's 1-based number (SW-619 C11). It is the
// slide's own, or a quick poll asked on the slide. Every lookup by slide in this folder goes through here.
[RegisterPerRequest]
public class OpenQuestions(AppDbContext db, IAudienceSessions sessions)
{
    // The slide's own word cloud or open question, else the live session's current quick poll of those presets when it was
    // asked on that slide, else null. For guests' reads and submits, the presenter's view, hide and restore, and publishing.
    public async Task<OpenQuestionAt?> AtAsync(string deckId, int slide, CancellationToken cancellationToken = default)
        => await OnSlideAsync(deckId, slide, cancellationToken) ?? await QuickAsync(deckId, slide, cancellationToken);

    // The slide's own word cloud or open question, never a quick one, else null. For open, close, new round and add time on
    // the slide, the agent tools, arrival, and rounds with a time limit, which a quick poll never has.
    public async Task<OpenQuestionAt?> OnSlideAsync(string deckId, int slide, CancellationToken cancellationToken = default)
    {
        var row = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1)
            .Select(s => new { s.Id, s.Layout, s.SlotsJson, ResponseId = db.OpenResponses.Where(r => r.SlideId == s.Id).Select(r => (Guid?)r.Id).FirstOrDefault() })
            .SingleOrDefaultAsync(cancellationToken);
        if (row == null || KindOf(row.Layout) is not { } kind)
        {
            return null;
        }
        return new OpenQuestionAt(kind, row.SlotsJson, slide, row.Id, QuickPollId: null, row.ResponseId);
    }

    private async Task<OpenQuestionAt?> QuickAsync(string deckId, int slide, CancellationToken cancellationToken)
    {
        if (await sessions.ForDeckAsync(deckId) is not { Phase: AudiencePhase.Live, SessionId: { } id })
        {
            return null;
        }
        var session = Guid.Parse(id);
        var quick = await db.QuickPolls.AsNoTracking()
            .Where(q => q.DeckId == deckId && q.SessionId == session && q.DismissedAt == null
                && (q.Preset == QuickPreset.Cloud || q.Preset == QuickPreset.Text)
                && db.Slides.Any(s => s.Id == q.AskedOnSlideId && s.DeletedAt == null && s.Position == slide - 1))
            .Select(q => new { q.Id, q.Layout, q.SlotsJson, ResponseId = db.OpenResponses.Where(r => r.QuickPollId == q.Id).Select(r => (Guid?)r.Id).FirstOrDefault() })
            .SingleOrDefaultAsync(cancellationToken);
        if (quick == null)
        {
            return null;
        }
        var kind = KindOf(quick.Layout) ?? throw new InvalidOperationException($"Quick poll {quick.Id} has layout {quick.Layout}.");
        return new OpenQuestionAt(kind, quick.SlotsJson, slide, SlideId: null, quick.Id, quick.ResponseId);
    }

    private static OpenResponseKind? KindOf(string layout)
    {
        if (layout == WordCloudLayout.Definition.Name)
        {
            return OpenResponseKind.WordCloud;
        }
        return layout == OpenTextLayout.Definition.Name ? OpenResponseKind.OpenText : null;
    }
}
