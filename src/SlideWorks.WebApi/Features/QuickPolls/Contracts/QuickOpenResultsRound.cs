using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// One word of a quick word cloud's round and how many guests sent it.
public sealed record QuickResultsWord(string Text, int Count);

// One round of a quick word cloud as get_poll_results gives it (C11): the words that are not hidden, most first.
public sealed record QuickCloudResultsRound(int Number, bool Open, int Answered, int Joined, IReadOnlyList<QuickResultsWord> Words);

// One round of a quick short text (C11): the first answers that are not hidden, in arrival order, and how many there are.
public sealed record QuickTextResultsRound(int Number, bool Open, int Answered, int Joined, IReadOnlyList<string> Answers, int Total);

// Either of the two among a quick poll's rounds. It has no options and no counts, and QuickRoundsConverter writes Shape in
// its place.
public sealed record QuickOpenResultsRound(int Number, bool Open, int Answered, int Joined, object Shape)
    : PollResultsRound(Number, Open, [], Answered, Joined, 0, []);
