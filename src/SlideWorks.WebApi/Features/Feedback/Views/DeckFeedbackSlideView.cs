namespace SlideWorks.WebApi.Features.Feedback.Views;

// One slide's threads (SW-2070), as part of DeckFeedbackView. Slide is the 1-based number the slide has today; a
// comment's own SlideId never reaches the wire.
public sealed record DeckFeedbackSlideView(int Slide, IReadOnlyList<FeedbackThreadView> Threads);
