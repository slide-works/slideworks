using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Copies;

namespace SlideWorks.WebApi.Tests.DeckFiles;

[TestFixture]
public class DeckFileCopySweeperTests
{
    private const string DECK = "deck-1";

    private readonly FakeTimeProvider _clock = new();
    private CopySourceBlobStore _blobs = null!;
    private DeckFileCopies _copies = null!;

    [SetUp]
    public void Create()
    {
        _blobs = new CopySourceBlobStore();
        _copies = NewCopies();
    }

    [TearDown]
    public void Dispose()
    {
        _blobs.Gate.Release();
        _copies.Dispose();
    }

    [Test]
    public async Task Sweep_WhenACopyIsUnusedForAnHour_ShouldDeleteIt()
    {
        var log = new Swept();
        using var sweeper = new DeckFileCopySweeper(_copies, _clock, log);
        await sweeper.StartAsync(CancellationToken.None);
        var unused = _blobs.Add(DECK, [1]);
        var read = _blobs.Add(DECK, [2]);
        await (await OpenAsync(unused)).DisposeAsync();
        await using var reading = await OpenAsync(read);
        CopyNames().ShouldBe([unused.ToString("N"), read.ToString("N")], ignoreOrder: true);

        _clock.Advance(DeckFileCopies.UNUSED_LIMIT);

        (await log.NextAsync()).ShouldBe("Deleted 1 unused deck file copies");
        CopyNames().ShouldBe([read.ToString("N")]);
        await (await OpenAsync(unused)).DisposeAsync();
        _blobs.Opened.ShouldBe(3);
        await sweeper.StopAsync(CancellationToken.None);
    }

    // A host that is disposed twice stops its services again after it disposed them.
    [Test]
    public async Task Stop_WhenAskedAgainAfterDispose_ShouldDoNothing()
    {
        var sweeper = new DeckFileCopySweeper(_copies, _clock, NullLogger<DeckFileCopySweeper>.Instance);
        await sweeper.StartAsync(CancellationToken.None);
        await sweeper.StopAsync(CancellationToken.None);
        sweeper.Dispose();

        await Should.NotThrowAsync(() => sweeper.StopAsync(CancellationToken.None));
    }

    [Test]
    public async Task Sweep_WhenACopyWasReadWithinTheHour_ShouldKeepIt()
    {
        var version = _blobs.Add(DECK, [1]);
        var stream = await OpenAsync(version);
        _clock.Advance(DeckFileCopies.UNUSED_LIMIT * 2);
        await stream.DisposeAsync();

        _clock.Advance(DeckFileCopies.UNUSED_LIMIT - TimeSpan.FromSeconds(1));
        _copies.Sweep().ShouldBe(0);
        _clock.Advance(TimeSpan.FromSeconds(1));
        _copies.Sweep().ShouldBe(1);
        CopyNames().ShouldBeEmpty();
    }

    [Test]
    public async Task Sweep_WhenTheWholeFolderWasRemovedFromOutside_ShouldForgetTheCopy()
    {
        var version = _blobs.Add(DECK, [1]);
        await (await OpenAsync(version)).DisposeAsync();
        CopyNames().ShouldBe([version.ToString("N")]);
        Directory.Delete(_copies.Folder, recursive: true);
        _clock.Advance(DeckFileCopies.UNUSED_LIMIT);

        _copies.Sweep().ShouldBe(1);
        _copies.Sweep().ShouldBe(0);
    }

    [Test]
    public async Task Sweep_WhenItRunsBetweenTheCopyAndItsFirstRead_ShouldKeepIt()
    {
        var version = _blobs.Add(DECK, [1]);
        _blobs.Gate.Arm(DeckFileStore.BlobKeyOf(DECK, version));
        var waiting = OpenAsync(version);
        await _blobs.Gate.EnteredAsync();
        _clock.Advance(DeckFileCopies.UNUSED_LIMIT * 2);
        _copies.Sweep().ShouldBe(0);
        _blobs.Gate.Release();

        await using var stream = await waiting;
        _clock.Advance(DeckFileCopies.UNUSED_LIMIT);
        _copies.Sweep().ShouldBe(0);

        stream.ReadByte().ShouldBe(1);
        CopyNames().ShouldBe([version.ToString("N")]);
        _blobs.Opened.ShouldBe(1);
    }

    [Test]
    public async Task Start_WhenAnotherInstanceSharesTheTempPath_ShouldClearOnlyADeadOnesFolder()
    {
        var version = _blobs.Add(DECK, [1]);
        await (await OpenAsync(version)).DisposeAsync();
        // As a process that died leaves it: the folder and its lock file, which nothing holds.
        var dead = Path.Combine(Path.GetTempPath(), $"slideworks-deck-files-{Guid.NewGuid():N}");
        Directory.CreateDirectory(dead);
        await File.WriteAllBytesAsync(Path.Combine(dead, "copy"), [1]);
        await File.WriteAllBytesAsync(dead + ".lock", []);
        using var other = NewCopies();
        using var sweeper = new DeckFileCopySweeper(other, _clock, NullLogger<DeckFileCopySweeper>.Instance);

        await sweeper.StartAsync(CancellationToken.None);

        Directory.Exists(dead).ShouldBeFalse();
        File.Exists(dead + ".lock").ShouldBeFalse();
        CopyNames().ShouldBe([version.ToString("N")]);
        File.Exists(_copies.Folder + ".lock").ShouldBeTrue();
        await sweeper.StopAsync(CancellationToken.None);
    }

    private DeckFileCopies NewCopies() => new(_blobs, _clock, NullLogger<DeckFileCopies>.Instance);

    private Task<Stream> OpenAsync(Guid version) => _copies.OpenAsync(DECK, version, CancellationToken.None);

    private IEnumerable<string> CopyNames() => Directory.GetFiles(_copies.Folder).Select(path => Path.GetFileName(path)).ToList();

    // The sweeper says when a round deleted something, which is what a test waits for.
    private sealed class Swept : ILogger<DeckFileCopySweeper>
    {
        private readonly TaskCompletionSource<string> _message = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task<string> NextAsync()
        {
            if (await Task.WhenAny(_message.Task, Task.Delay(TimeSpan.FromSeconds(10))) != _message.Task)
            {
                throw new TimeoutException("No copy was swept within 10 seconds.");
            }

            return await _message.Task;
        }

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => _message.TrySetResult(formatter(state, exception));
    }
}
