using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// What a guest's phone gets for a poll slide (poll-activity.json, V5): the value of audienceState.activity and of
// GuestPollView.Activity. Round is the open or closed round's id and null in draft. Number is the round's number, or in
// draft the number the next round will get. Correct is null until the presenter shows the answer, then the 1-based option
// number. Ask is what a question needs answered (SW-10 C5), left off a poll. Answer is a guess's real number, null and left off until it is shown (C6). QuestionType is the type of the slide it was read from, for the guest's view, and is never written. Clock is there only while a round with a limit is open. Quiz is there only on a quiz slide (C10). Quick is there only on a quick poll (SW-619 C4). It never carries counts, Opens or Privacy: counts travel only in a PollTally a guest may see (PollVisibility).
public sealed record PollActivity(
    string? Round,
    int Number,
    PollPhase Phase,
    string Question,
    IReadOnlyList<string> Options,
    PollPick Pick,
    int? Max,
    PollResults Results,
    bool RoomSeesCounts,
    int? Correct,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] PollAnswersForm Answers = PollAnswersForm.Choice,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionAsk? Ask = null,
    [property: JsonIgnore] IQuestionType? QuestionType = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Answer = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RoundClock? Clock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuizActivity? Quiz = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuickActivity? Quick = null)
{
    public const string TYPE = "poll";

    // The activity's kind, so a later activity (a scale, a word cloud) can share audienceState.activity.
    [JsonPropertyOrder(-1)]
    public string Type => TYPE;
}
