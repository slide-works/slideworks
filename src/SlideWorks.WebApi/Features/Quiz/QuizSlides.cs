using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.Quiz;

// Reads the slide and its quiz column in one query. Nothing of the slide's text or settings is logged.
[RegisterPerRequest(For = typeof(IQuizSlides))]
public class QuizSlides(AppDbContext db, ILogger<QuizSlides> logger) : IQuizSlides
{
    public async Task<QuizSlide?> FindAsync(string deckId, int slide)
    {
        var found = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1 && s.Layout == QuizContent.LAYOUT)
            .Join(db.Polls, s => (Guid?)s.Id, p => p.SlideId, (s, p) => new { Slide = s, p.Quiz })
            .SingleOrDefaultAsync();
        if (found?.Quiz is not { } stored)
        {
            return null;
        }
        if (QuizSettings.Read(stored) is not { } settings)
        {
            logger.LogError("The quiz settings of slide {SlideId} of deck {DeckId} can't be read", found.Slide.Id, deckId);
            return null;
        }
        var content = QuizContent.Of(found.Slide.SlotsJson);
        if (!settings.Fits(content))
        {
            logger.LogError("The quiz settings of slide {SlideId} of deck {DeckId} don't fit its questions", found.Slide.Id, deckId);
            return null;
        }
        return new QuizSlide(found.Slide, content, settings);
    }
}
