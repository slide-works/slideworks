namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One played quiz in QuizResultsList: the run to ask for, the quiz's title and the day it was played, ready to show.
public sealed record QuizResultsEntry(string Run, string Title, string PlayedOn);
