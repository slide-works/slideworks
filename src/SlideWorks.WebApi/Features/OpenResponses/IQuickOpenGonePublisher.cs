using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Tells every screen that a quick word cloud or short text is dismissed (SW-619 C11): the preset's event, to the room and
// the presenter, with quick.dismissed true, no round and no entries. A client reads only the quick poll's id and dismissed
// from it. Slide is the asked-on slide's 1-based number now, or the number it was asked at when that slide has been
// deleted. Call it after the commit, holding no lock.
public interface IQuickOpenGonePublisher
{
    Task PublishGoneAsync(string deckId, int slide, Guid quickId, QuickPreset preset);
}
