namespace SlideWorks.WebApi.Realtime.LiveState;

// This process as one of the pods (C5). Id is new per process. AliveAsync says which of the given pod ids still heartbeat; in
// memory only this pod is alive.
public interface ILivePods
{
    string Id { get; }

    Task<IReadOnlySet<string>> AliveAsync(IReadOnlyCollection<string> podIds);
}
