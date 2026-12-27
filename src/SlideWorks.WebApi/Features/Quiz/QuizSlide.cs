using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Slides;

namespace SlideWorks.WebApi.Features.Quiz;

// A quiz slide as it is now: the row (untracked), what its slots say and its settings.
public sealed record QuizSlide(Slide Slide, QuizContent Content, QuizSettings Settings);
