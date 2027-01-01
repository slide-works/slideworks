namespace SlideWorks.WebApi.Features.OpenResponses.Contracts;

// The body of hide and restore, which may be left out (SW-619 C11). Round is the round the screen was showing; quick poll
// screens always send it. Text is a word cloud's word as the screen showed it: given, the word is found by it and the
// number is not used, as a word's number is its rank and can name another word by now. Quick screens always send it for
// a word cloud.
public sealed record EntryChangeRequest(string? Round = null, string? Text = null);
