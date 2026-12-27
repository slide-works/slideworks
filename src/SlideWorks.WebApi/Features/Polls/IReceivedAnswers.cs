namespace SlideWorks.WebApi.Features.Polls;

// The answers this server has received and not yet stored or refused, by the round they name. An answer counts by when it
// arrived (SW-11 C1), so a quiz's close waits for these before it counts its Final. It is AnswerWriter; a singleton.
public interface IReceivedAnswers
{
    // Notes an answer for the round as received, until what it returns is disposed: once the answer is stored or refused.
    IDisposable Receive(Guid roundId);

    // Completes once the answers noted for the round so far are all done with, or after the limit. Ones noted later are not
    // waited for, so a room that goes on tapping can't hold a close. Call it outside any transaction: the answers need the
    // round's lock to be stored.
    Task WhenStoredAsync(Guid roundId, TimeSpan limit);
}
