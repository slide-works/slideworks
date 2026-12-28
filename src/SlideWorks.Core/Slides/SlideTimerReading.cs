namespace SlideWorks.Core.Slides;

// What SlideTimerRules.Read made of a timer argument: the timer, or every error it found. Timer is null when there
// are errors, and also, with none, when the argument was left out or null.
public sealed record SlideTimerReading(SlideTimer? Timer, IReadOnlyList<string> Errors);
