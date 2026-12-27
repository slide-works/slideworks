using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Quiz;

// The run whose leaderboard stands for a quiz in one talk (C14): the last with a counting round. A run started with "Play the
// quiz again" has none until a question closes, nor while its only closed one is asked again, so the one before it stands.
[RegisterPerRequest]
public class QuizLastRuns(QuizResultsReader results)
{
    // Per talk and slide. ListAsync gives the newest first.
    public async Task<IReadOnlyList<PlayedQuiz>> ListAsync(string deckId)
        => [.. (await results.ListAsync(deckId)).DistinctBy(quiz => (quiz.SessionId, quiz.SlideId))];
}
