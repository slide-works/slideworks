using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Render.Print;

// One poll slide's newest opened round in the newest session (deck-print.json "polls"): the client's PollScreen plus the
// slide. Counts are always filled, since only a person who can present the deck downloads the PDF. Max is null unless
// Pick is upTo, Correct is null unless AnswerShown. Replies and Words are what the presenter's PollControlView holds for
// the round, with a null list sent as an empty one. A question (SW-10 C10) has empty Counts and adds Ask and Results,
// and a shown guess its real number, Answer.
public record PrintPoll(
    int Slide,
    PollPhase Phase,
    int Number,
    int Answered,
    IReadOnlyList<int> Counts,
    bool AnswerShown,
    int? Correct,
    PollPick Pick,
    int? Max,
    PollAnswersForm Answers,
    IReadOnlyList<string> Replies,
    IReadOnlyList<PollWord> Words,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionAsk? Ask = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuestionResults? Results = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Answer = null);
