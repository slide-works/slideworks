namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// The winners (C10): the first three rows, how many others share the third row's place, and how many players share first
// place (1 when one player has it alone). When nobody scored there is no podium at all.
public sealed record QuizPodiumView(IReadOnlyList<QuizRow> Rows, int TiedMore, int SharedFirst);
