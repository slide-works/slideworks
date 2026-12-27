using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Quiz;

// The one place a quiz run or quiz round is made, opened, closed or changed (C7), with one exception: the quiz's edits write
// a counting round's Correct and the run's Revision in their own transaction, under the deck lock (C6). Slide is the
// 1-based slide number. Implemented by QuizRounds; per request. Callers: QuizController (the presenter's actions), the
// quiz's arrival observer (ArriveAsync), its deadline source (OpenDueAsync, CloseDueAsync, AnnounceAsync) and
// LiveCommands.EndAsync (EndSessionAsync).
//
// Locks: every write is one transaction that takes Polls.DeckLock(deckId) first and then Polls.RoundLock of a round it
// closes, reads again under them and checks before it writes. The session's unclosed quiz round is read with
// QuizRoundRows. Refresh (IAudienceRelay) and publish (IPollPublisher) come after the commit, never under the lock, and
// IRoundDeadlines.Changed after a commit that made or moved a deadline. No caller holds the deck lock, the feed's or the
// publisher's when it calls. A LiveUnavailableException (503) from the refresh or publish can escape after the commit; the
// change then stands.
//
// Row order, in every transaction that writes both: QuizPlayer rows before the QuizRun row. So opening a question clears
// the players' Renamed first and raises the run's Revision after it, and nothing that writes players has updated the run
// before them. (IQuizPlayers never holds both: it commits the player, then raises each run on its own.)
//
// The presenter's actions check, in order: the slide is a quiz (else NotFoundException, 404), the deck is live (else
// ConflictException not_live), the live presentation is on this slide (IPresentations.GetAsync, which takes no lock; no
// presentation or another slide is ConflictException wrong_phase, since a run keeps its Step after the presenter leaves),
// then run and question against the current run's Step and the action's phase (else wrong_phase). Both codes are
// PollRefusals'. A refusal writes nothing, records nothing, publishes nothing and wakes no deadline. Each returns
// IQuizViews.ControlAsync's view after the commit; if that is null by then (CloseAsync apart) it is NotFoundException, and
// the change stands. Who may call is checked by the route, not here.
//
// Closing, leaving and ending never need IQuizSlides.FindAsync to give a quiz, and never throw because of what the slide
// now holds, since its slots or settings can change or break while a round runs. They work from the session's unclosed quiz
// round and its own LimitMs and Correct. Final takes the question and its options from the slide's slots. When the slots no
// longer read as a quiz, or have fewer questions than the round's, Final holds an empty question text, the counts by pick
// up to the highest pick or the round's Correct, whichever is further, and one empty option for each count.
//
// Besides rows this owns: QuizRun.Revision goes up on every open, close, drop, replay and new run, written as
// "Revision = Revision + 1" in the database (ExecuteUpdateAsync), because names raise it under no deck lock; and opening a
// question sets QuizPlayer.Renamed to false for the session's players (C8).
public interface IQuizRounds
{
    // Opens a scheduled round now; on a waiting question schedules it for now + 3 s. On a round scheduled less than 1 s ago
    // it changes nothing and returns the view, so a double press or a second device doesn't skip Get ready.
    Task<PollControlView> StartAsync(string deckId, int slide, QuizActionRequest at);

    // Closes the open round, which then counts. at.Run and at.Question are checked against that round, not the slots. So on a
    // slide that no longer reads as a quiz it still closes the round open on it, and returns null because there is no view to
    // give (the route answers 404). Null never means that nothing was closed: a slide that isn't a quiz and has no open round
    // is NotFoundException.
    Task<PollControlView?> CloseAsync(string deckId, int slide, QuizActionRequest at);

    // 10 more seconds (C2). BadRequestException "seconds: must be 10" for any other number, checked first. wrong_phase when
    // the round isn't open or its time is up.
    Task<PollControlView> AddTimeAsync(string deckId, int slide, QuizTimeRequest at);

    // Shows the answer of a closed round. On one already shown it changes nothing and returns the view.
    Task<PollControlView> ShowAnswerAsync(string deckId, int slide, QuizActionRequest at);

    // From closed or shown: a new round for this question, scheduled. The old round counts until the new one opens (C5);
    // from that opening its answers no longer do.
    Task<PollControlView> ReplayAsync(string deckId, int slide, QuizActionRequest at);

    // From any winners step: a new run at step 0. Names stay. wrong_phase when at.Run isn't the current run. After the commit
    // a presentation still on this slide's winners goes to its step 0 (IPresentations.ToRestartedQuizAsync); a failure there
    // is logged and the call succeeds.
    Task<PollControlView> AgainAsync(string deckId, int slide, QuizAgainRequest at);

    // The presenter is on this slide and step (any slide, a quiz or not). In a live session: makes a quiz slide's run when
    // there is none, saves its Step, ends what was left behind (scheduled: dropped, ClosedAt with no Final; open: closed and
    // counts) and then starts what was reached (C7). A changed Step is always saved, refreshed and published, board to
    // winners and each reveal included. Does nothing when the deck isn't live, when the Step is the saved one and nothing was
    // left or reached, or when isCurrent (asked under the deck lock, before any write) answers false. It refuses nothing and
    // throws only when the database or the live store fails. Leaving works whatever slide the round was on, deleted or
    // unreadable.
    Task ArriveAsync(string deckId, int slide, int step, Func<Task<bool>>? isCurrent = null);

    // Opens the scheduled round whose OpensAt has come: OpenedAt is now, ClosesAt from it. The run's first round also takes
    // the quiz's scoring as it is now (C6). When the slide is deleted or its settings can't be read (FindAsync is null), or
    // the session has ended, it drops the round instead (ClosedAt, no Final). It ends at the commit and returns true when it
    // opened or dropped the round, which the caller then announces. False, and nothing done, when the round is opened,
    // closed or not due, or the slide moved while it was being read (the next turn tries again), so any number of instances
    // may call it.
    Task<bool> OpenDueAsync(Guid roundId);

    // Closes the open round whose time ran out (ClosesAt + 500 ms, C1), as CloseAsync does, with no person as the activity's
    // actor, one left by an ended session too. Returns true when it closed it, else false with nothing done.
    Task<bool> CloseDueAsync(Guid roundId);

    // Refreshes the audience and publishes the presenter's view as the round's quiz stands now. It changes nothing, so it may
    // be called again. An unknown round does nothing.
    Task AnnounceAsync(Guid roundId);

    // Ending the live session, called before the session is ended: closes the session's open quiz round with its Final, or
    // drops its scheduled one. Does nothing when the session has no unclosed quiz round.
    Task EndSessionAsync(string deckId, Guid sessionId);
}
