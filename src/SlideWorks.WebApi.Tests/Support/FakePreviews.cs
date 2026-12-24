using System.Collections.Concurrent;
using System.Text.Json;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Tests.Support;

// The test double for IPreviews, for a test that swaps it in. It holds one preview, the one of the sample
// page-preview.json, which ReadAsync answers. A slide sent again as it was drawn is kept, as the store keeps it; the other
// things the store puts in a slide's hash are left out. Calls read "open:<key>", "start", "drawing:<n>", "drawn:<n>",
// "failed:<n>" and "end:done" or "end:stopped".
public sealed class FakePreviews : IPreviews
{
    public const string ID = "pv_T4nq8LxW2c";

    // Where image files are sent; nothing answers there.
    public const string UPLOAD_URL = "http://localhost/api/previews/" + ID + "/files/upload-token";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private readonly ConcurrentQueue<string> _calls = new();
    private readonly ConcurrentDictionary<int, (string Json, PreviewPicture Picture)> _drawn = new();
    private readonly ConcurrentDictionary<string, bool> _uploaded = new(StringComparer.Ordinal);
    private Dictionary<int, string> _sent = [];
    private PreviewRun? _run;
    private int _runs;

    public IReadOnlyList<string> Calls => [.. _calls];

    // What the last run was started with.
    public PreviewSlides? Started { get; private set; }

    // Marks a name as one MissingImagesAsync finds: an uploaded file or a picture's id.
    public void Upload(string name) => _uploaded[name] = true;

    // As a newer call would: every later write of the current run answers false.
    public void Supersede() => Interlocked.Increment(ref _runs);

    public Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct)
    {
        _calls.Enqueue($"open:{key}");
        return Task.FromResult(new PreviewRef(ID, UPLOAD_URL));
    }

    public Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct)
    {
        _calls.Enqueue("start");
        Started = slides;
        using var sent = JsonDocument.Parse(slides.SlidesJson);
        _sent = sent.RootElement.EnumerateArray().Select((slide, index) => (Number: index + 1, Json: slide.GetRawText()))
            .ToDictionary(slide => slide.Number, slide => slide.Json);
        var accepted = slides.Slides.Where(s => s.Refusal is null).Select(s => s.Number).ToList();
        var kept = accepted.Where(n => _drawn.TryGetValue(n, out var drawn) && drawn.Json == _sent[n]).ToList();
        foreach (var number in _drawn.Keys.Except(kept).ToList())
        {
            _drawn.TryRemove(number, out _);
        }
        _run = new PreviewRun(Interlocked.Increment(ref _runs), accepted.Except(kept).ToList(), kept) { PreviewId = previewId };
        return Task.FromResult(_run);
    }

    public Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct) => Write(run, $"drawing:{number}");

    public async Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct)
    {
        var current = await Write(run, $"drawn:{number}");
        if (current)
        {
            _drawn[number] = (_sent[number], new PreviewPicture(number, drawn.Png, drawn.Findings));
        }
        return current;
    }

    public Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct) => Write(run, $"failed:{number}");

    public Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct) => Write(run, done ? "end:done" : "end:stopped");

    public Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct)
        => id == ID ? Task.FromResult(Sample()) : throw new NotFoundException(DraftRenders.NOT_FOUND);

    public Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct)
        => id == ID && Sample().Slides.Any(s => s.Number == number && s.Picture is not null)
            ? Task.FromResult(FakeRenderEngine.PNG.ToArray())
            : throw new NotFoundException(DraftRenders.NOT_FOUND);

    public Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<PreviewPicture>>(
            run.Run == Volatile.Read(ref _runs) ? [.. _drawn.Values.Select(d => d.Picture).OrderBy(p => p.Number)] : []);

    public Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<string>>([.. names.Where(name => !_uploaded.ContainsKey(name))]);

    public static PreviewView Sample()
        => JsonSerializer.Deserialize<PreviewView>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "page-preview.json")), JSON)!;

    private Task<bool> Write(PreviewRun run, string call)
    {
        _calls.Enqueue(call);
        return Task.FromResult(run.Run == Volatile.Read(ref _runs));
    }
}
