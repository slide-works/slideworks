namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Passes every request to the handler it wraps and keeps the host of each, in arrival order, so a test can say which hosts
// the app reached (FakeLlamaServer records only chat bodies). Reset forgets them.
public sealed class RequestHostRecorder(HttpMessageHandler inner) : DelegatingHandler(inner)
{
    private readonly Lock _gate = new();
    private readonly List<string> _hosts = [];

    public IReadOnlyList<string> Hosts
    {
        get
        {
            lock (_gate)
            {
                return [.. _hosts];
            }
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _hosts.Clear();
        }
    }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            _hosts.Add(request.RequestUri?.Host ?? "");
        }
        return base.SendAsync(request, cancellationToken);
    }
}
