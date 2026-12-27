using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// What update_slide does to a slide's quiz, checked before anything is written. Settings are the ones to store, null when
// the slide is no quiz afterwards; Leaves says it was one and so loses them. Announce says the deck is live and what the
// room or the presenter sees of the quiz changed.
public sealed record QuizSlideEdit(QuizSettings? Settings, bool Leaves, bool Announce);
