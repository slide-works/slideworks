using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Quiz;

// The run whose leaderboard stands for a quiz in one talk (C14): the last in which a question ran to its end. A run started
// with "Play the quiz again" and left before any question closed has no result, so the one before it still stands.
[RegisterPerRequest]
public class QuizLastRuns(QuizResultsReader results)
{
    // Per talk and slide. ListAsync gives the newest first.
    public async Task<IReadOnlyList<PlayedQuiz>> ListAsync(string deckId)
        => [.. (await results.ListAsync(deckId)).DistinctBy(quiz => (quiz.SessionId, quiz.SlideId))];
}
