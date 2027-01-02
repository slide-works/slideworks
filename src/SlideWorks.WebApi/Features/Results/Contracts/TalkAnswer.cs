namespace SlideWorks.WebApi.Features.Results.Contracts;

// One typed answer. Number orders the answers and is what "after" takes; it says nothing about who sent it.
public sealed record TalkAnswer(int Number, string Text);
