using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Polls;

// Which form the answers of each poll round of a talk took (SW-12 K3), so results read a round by what it collected and
// not by what its slide collects now. Reads only. Per request, because it uses the database.
[RegisterPerRequest]
public class PollForms(AppDbContext db)
{
    // The rule for one round. An open round has its slide's form now, which can't change while it is open. A closed one has
    // the stored form. One closed before forms were stored is a choice when no answer of it has a text; otherwise the
    // slide's form now if that is a typed one, else text.
    public static PollAnswersForm FormOf(bool open, PollAnswersForm? stored, bool typed, PollAnswersForm slideNow)
    {
        if (open)
        {
            return slideNow;
        }
        if (stored is { } kept)
        {
            return kept;
        }
        if (!typed)
        {
            return PollAnswersForm.Choice;
        }
        return slideNow == PollAnswersForm.Choice ? PollAnswersForm.Text : slideNow;
    }

    // By round id, every opened slide and quick poll round of the talk, question rounds included (they are choices).
    // Drafts, discarded drafts, quiz and Q&A rounds are not in it. One query.
    public async Task<IReadOnlyDictionary<Guid, PollAnswersForm>> ReadAsync(Guid sessionId, CancellationToken ct)
    {
        var rounds = await (
            from round in db.PollRounds.AsNoTracking()
            join poll in db.Polls on round.PollId equals poll.Id
            where round.SessionId == sessionId && round.OpenedAt != null && (round.Kind == PollKind.Slide || round.Kind == PollKind.Quick)
            select new { round.Id, round.ClosedAt, round.Final, poll.Answers, Typed = db.PollAnswers.Any(a => a.RoundId == round.Id && a.Text != null) }
        ).ToListAsync(ct);
        return rounds.ToDictionary(r => r.Id, r => FormOf(r.ClosedAt == null, r.Final?.Form, r.Typed, r.Answers));
    }
}
