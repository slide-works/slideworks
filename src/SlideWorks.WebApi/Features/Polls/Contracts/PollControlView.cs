using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// What the presenter's controls show for a poll slide (poll-control.json, V4): every poll route's response and the
// pollControl event's payload. Seq only increases (the poll ILiveSeq scope), so a late view is dropped. Slide is the 1-based slide number.
// Round is the round id, null in draft; Number is the round's number, or in draft the number it gets when opened. Counts
// are always there, because a person who can present always sees them; RoomSeesCounts says whether the room does too.
// Rounds lists this session's closed rounds, oldest first. A question (SW-10 C5) adds Ask and Results, its Counts are
// empty, and both are left off a poll. QuestionType is the type of the slide this view was read from, for the publisher,
// and is never written. Clock is there only while a round with a limit is open.
// Quiz is there only on a quiz slide (C10). Quick is there only on a quick poll (SW-619 C3); Slide is then the number of
// the slide it was asked on, and Question is empty when none was typed.
public sealed record PollControlView(
    long Seq,
    int Slide,
    string? Round,
    int Number,
    PollPhase Phase,
    PollSettings Settings,
    string Question,
    IReadOnlyList<string> Options,
    int Answered,
    int Joined,
    IReadOnlyList<int> Counts,
    bool RoomSeesCounts,
    bool Revealed,
    bool AnswerShown,
    IReadOnlyList<PollRoundSummary> Rounds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Replies = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PollWord>? Words = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionAsk? Ask = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionResults? Results = null,
    [property: JsonIgnore] IQuestionType? QuestionType = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RoundClock? Clock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuizControl? Quiz = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuickControl? Quick = null);
