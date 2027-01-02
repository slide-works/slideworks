namespace SlideWorks.WebApi.Features.Results.Contracts;

// One opened round of a question (K2). Id is the round's own row's, so it is unique in the deck. Number counts from 1.
// Type is poll, scales, ranking, points, grid, guess, pin, wordCloud, openText, quiz or qa.
public sealed record TalkRound(string Id, int Number, string Type, string Question, bool Open, int Answered, RoundAnswers Answers);
