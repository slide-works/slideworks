namespace SlideWorks.WebApi.Realtime.Presenting;

// Play again moved the presenter from this slide's winners to its start. Kept in the stored presentation, so that any pod
// knows a move to the winners that was sent before it (see Live.Move).
internal sealed record RestartedQuiz(int Slide, IReadOnlyList<int> Winners, Mark At);
