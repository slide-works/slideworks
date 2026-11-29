using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// IEngineSettings for tests (SW-943 K5): settable and recording. It answers the snapshot last Set, at first no default
// model and no overrides, and counts each read in Reads. Add it with FakeEngineSettings.AddTo. The app is shared by a
// fixture's tests, so a test that sets a snapshot calls Reset when it is done.
public sealed class FakeEngineSettings : IEngineSettings
{
    public static readonly EngineSettingsSnapshot Empty = new(null, []);

    private readonly Lock _gate = new();
    private EngineSettingsSnapshot _snapshot = Empty;
    private int _reads;

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeEngineSettings>().AddSingleton<IEngineSettings>(provider => provider.GetRequiredService<FakeEngineSettings>());

    public int Reads
    {
        get
        {
            lock (_gate)
            {
                return _reads;
            }
        }
    }

    public void Set(EngineSettingsSnapshot snapshot)
    {
        lock (_gate)
        {
            _snapshot = snapshot;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _snapshot = Empty;
            _reads = 0;
        }
    }

    public Task<EngineSettingsSnapshot> CurrentAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_gate)
        {
            _reads++;
            return Task.FromResult(_snapshot);
        }
    }
}
