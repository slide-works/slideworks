namespace SlideWorks.Core.Polls.Quiz;

// The first three rows. TiedMore is how many others share the third row's place. SharedFirst is how many players are in
// first place, the one winner included: 1 when first is not shared.
public sealed record QuizPodium(IReadOnlyList<QuizStanding> Rows, int TiedMore, int SharedFirst);
