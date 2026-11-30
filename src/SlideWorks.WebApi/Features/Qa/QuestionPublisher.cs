using Agoda.IoC.Core;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Features.Qa.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Qa;

// The one publisher of questionControl and questionTally (Q5). For a deck it publishes, in this order:
// - questionControl, the presenter's whole view from IQuestionModeration.ControlAsync, for audience-watch:{deckId};
// - questionTally, while the deck is live with a Q&A round, for audience:{deckId}: the round's list revision from
//   QaRevisions and the votes of only the questions another guest may see, that is neither hidden nor waiting.
// Not live, questions off (whatever round the view still names), or no round: the control only. Each event carries its type; which hub group gets it is
// AudienceEventsRelay's job.
//
// Publishes for one deck run one at a time across pods behind the lock qa-publish:<deck id>, with seq taken inside it, so one
// publish's events all go out before the next one's and the last tally on the wire is from the last read, whichever pod made
// it. Each event goes by PublishDeliveredAsync, so the lock is held until this pod's hub send has completed and another pod's
// newer events cannot overtake these on the wire. The lock is this publisher's own: it never runs inside the audience feed's or the poll publisher's. It holds no state
// that is written back, so nothing needs a compare-and-set; a lease that lapses mid-publish at worst lets two publishes
// overlap, and each reads the control view afresh, so the later read still carries the higher seq. A singleton: IQuestionModeration is per request, so it is resolved in a scope
// of its own on each call.
[RegisterSingleton(For = typeof(IQuestionPublisher))]
public sealed class QuestionPublisher(IServiceScopeFactory scopes, IAudienceEvents events, ILiveSeq seq, QaRevisions revisions, ILiveLocks locks) : IQuestionPublisher
{
    public async Task PublishAsync(string deckId)
    {
        await using (await locks.AcquireAsync(LiveKeys.QaPublishLock(deckId)))
        {
            await PublishInsideLockAsync(deckId);
        }
    }

    private async Task PublishInsideLockAsync(string deckId)
    {
        var stamp = await seq.NextAsync(LiveScopes.QA);
        QaControlView control;
        await using (var scope = scopes.CreateAsyncScope())
        {
            control = await scope.ServiceProvider.GetRequiredService<IQuestionModeration>().ControlAsync(deckId);
        }
        await events.PublishDeliveredAsync(new QuestionControl(deckId, control with { Seq = stamp }));
        if (!control.Live || control.Settings.Questions == QaQuestions.Off || control.Round is not { } round)
        {
            return;
        }
        var votes = control.Questions
            .Where(q => !q.Hidden && q.State != QuestionState.Waiting)
            .OrderBy(q => q.Number)
            .Select(q => new QuestionVotes(q.Number, q.Votes))
            .ToList();
        await events.PublishDeliveredAsync(new QuestionTally(deckId, round, await revisions.CurrentAsync(round), votes));
    }
}
