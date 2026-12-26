using System.Text.Json;

namespace SlideWorks.Core.Polls.Questions;

// One question type, one per layout (SW-10 C1). All pure and synchronous. Slots are the layout's, already validated. An
// ask, a count of texts and the answers' values all belong to one round of this type.
public interface IQuestionType
{
    string Layout { get; }

    // When the room sees the results, unless the slide says otherwise.
    PollResults DefaultResults { get; }

    // The slot those texts are in, or null for a type with no list of texts.
    string? TextsSlot { get; }

    // The statements, items or options, in written order.
    IReadOnlyList<string> Texts(JsonElement slots);

    QuestionAsk Ask(JsonElement slots);

    // What an answer's meaning depends on, never wording (C4).
    string Shape(JsonElement slots);

    // What a round of this shape ran with (C10), or null when the string is not a shape Shape writes for this type.
    QuestionRoundSettings? Settings(string shape);

    // The first rule an answer's values break, or null when they are an answer (C2).
    string? Check(QuestionAsk ask, int textCount, IReadOnlyList<int> values);

    // The results of these answers, each one the values Check accepted.
    QuestionResults Count(QuestionAsk ask, int textCount, IReadOnlyList<IReadOnlyList<int>> answers);

    // False for a type that sends phones no number, so that their reads need neither its results nor its answers' values.
    bool HasRoom => true;

    // The one number per text that phones get (C5), or null for a type that sends none.
    IReadOnlyList<decimal?>? Room(QuestionAsk ask, QuestionResults results);

    // Every answer a closed round keeps one by one, ascending, for a type whose phones are later compared with them (a
    // guess, C6); null for the rest. They never leave the server. answers are the ones Check accepted.
    IReadOnlyList<int>? Guesses(IReadOnlyList<IReadOnlyList<int>> answers) => null;
}
