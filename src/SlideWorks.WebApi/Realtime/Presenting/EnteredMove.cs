namespace SlideWorks.WebApi.Realtime.Presenting;

// The move that last took the presenter onto a quiz slide, as it was sent. Kept in the stored presentation until the
// position changes, so that any pod knows the same move sent again (see Live.Move).
internal sealed record EnteredMove(int Slide, int Step, Mark At);
