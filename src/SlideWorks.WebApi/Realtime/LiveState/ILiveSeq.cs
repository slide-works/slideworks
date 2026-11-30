namespace SlideWorks.WebApi.Realtime.LiveState;

// A sequence per scope that rises across pods and restarts (C5): strictly greater than every earlier value of the scope on any
// pod, and at least the current wall-clock Unix ms. Scopes in use: audience, poll, qa.
public interface ILiveSeq
{
    Task<long> NextAsync(string scope);
}
