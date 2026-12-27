using Agoda.IoC.Core;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// The one publisher of pollControl and pollTally (V5). For the poll on a slide it publishes, in this order:
// - pollControl, the presenter's view, for audience-watch:{deckId};
// - pollTally for the audience, with counts only when PollVisibility says the room sees them;
// - pollTally for the results group, always with counts, while an "afterAnswer" round is open.
// A question (SW-10 C5) goes the same way, with its results in the presenter's view and, in a tally, Room in place of
// Counts: its numbers, or null wherever a poll's counts would be left out.
// A quiz (SW-11 C10) publishes only the presenter's view.
// A slide that runs no rounds publishes nothing, and a draft publishes only the presenter's view. While the round is open,
// Answered and Counts come from IPollTallies; once it is closed they are the view's own, its Final snapshot, and the tally is
// not read. Each event carries its Target or its type; which hub group gets it is AudienceEventsRelay's job.
//
// Publishes for one deck run one at a time across pods behind the lock poll-publish:<deck id> (ILiveLocks), with seq taken
// inside it, so one publish's events all go out before the next one's, and the last tally on the wire is from the last read
// of the database. pollTally carries no seq, so without the lock a slow publish that read an open tally could land after the
// close and leave phones on a stale count. Events go out with PublishDeliveredAsync, so the lease is held until this pod's hub
// send of them has completed, not only until they are queued. The lease is released on every path, a Redis failure included. A singleton: IPolls
// is per request, so it is resolved in a scope of its own on each call.
[RegisterSingleton(For = typeof(IPollPublisher))]
public sealed class PollPublisher(IServiceScopeFactory scopes, IPollTallies tallies, IAudienceEvents events, ILiveSeq seq, ILiveLocks locks, TimeProvider clock) : IPollPublisher
{
    public async Task PublishAsync(string deckId, int slide)
    {
        await using var lease = await locks.AcquireAsync(LiveKeys.PollPublishLock(deckId));
        await PublishInsideGateAsync(deckId, slide);
    }

    private async Task PublishInsideGateAsync(string deckId, int slide)
    {
        var stamp = await seq.NextAsync(LiveScopes.POLL);
        PollControlView? control;
        await using (var scope = scopes.CreateAsyncScope())
        {
            control = await scope.ServiceProvider.GetRequiredService<IPolls>().ControlAsync(deckId, slide);
        }
        if (control is null)
        {
            return;
        }
        // A quiz (SW-11 C10): its view stamped its own seq, and the room is sent no tally.
        if (control.Quiz is not null)
        {
            await events.PublishDeliveredAsync(new PollControl(deckId, ActivityClocks.Restamp(control, clock.GetUtcNow())));
            return;
        }
        if (control.Phase == PollPhase.Draft || control.Round is not { } round)
        {
            await events.PublishDeliveredAsync(new PollControl(deckId, control with { Seq = stamp }));
            return;
        }
        var open = control.Phase == PollPhase.Open;
        var roomSees = PollVisibility.RoomSees(control.Settings.Results, control.Revealed, !open);
        var view = control with { Seq = stamp };
        var type = control.QuestionType;
        IReadOnlyList<decimal?>? numbers = null;
        if (type is null)
        {
            if (open)
            {
                var tally = await tallies.ReadAsync(round, control.Options.Count);
                view = view with { Answered = tally.Answered, Counts = tally.Counts };
            }
        }
        else if (open)
        {
            var tally = await tallies.ReadQuestionAsync(round, type, control.Ask!, control.Options.Count, withDots: roomSees);
            view = view with { Answered = tally.Answered, Results = tally.Results };
            numbers = tally.Room;
        }
        else
        {
            numbers = type.Room(control.Ask!, control.Results!);
        }
        PollTally Tally(PollTallyTarget target, bool sees)
        {
            if (type is null)
            {
                return new PollTally(deckId, target, round, view.Answered, sees ? view.Counts : null);
            }
            return new PollTally(deckId, target, round, view.Answered, null, new TallyRoom(sees ? numbers : null));
        }

        await events.PublishDeliveredAsync(new PollControl(deckId, ActivityClocks.Restamp(view, clock.GetUtcNow())));
        await events.PublishDeliveredAsync(Tally(PollTallyTarget.Audience, roomSees));
        if (open && control.Settings.Results == PollResults.AfterAnswer)
        {
            await events.PublishDeliveredAsync(Tally(PollTallyTarget.Results, sees: true));
        }
    }
}
