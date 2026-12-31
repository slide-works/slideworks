namespace SlideWorks.WebApi.Features.Polls;

// Tells the presenter's screens that a quick poll is dismissed (SW-619 C3): a pollControl with a new seq and
// quick.dismissed true. Slide is the asked-on slide's 1-based number now, or the number it was asked at when that slide has
// been deleted. A client reads only the quick poll's id and dismissed from it. Call it after the commit, holding no lock.
public interface IQuickGonePublisher
{
    Task PublishGoneAsync(string deckId, int slide, Guid quickId);
}
