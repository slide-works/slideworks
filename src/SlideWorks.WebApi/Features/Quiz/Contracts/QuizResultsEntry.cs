namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One played quiz in QuizResultsList: the run to ask for, the quiz's title and when it was played, date and time of day, ready to show.
public sealed record QuizResultsEntry(string Run, string Title, string PlayedOn);
