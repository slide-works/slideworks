using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The admin Speech to text API of L5 over the real table: the refusals with their exact messages, activation per language
// and the latency table over the last 30 days. Tests share one database, so each uses its own model ids and languages.
[TestFixture]
public class AdminSpeechTests : ApiTestFixture
{
    private const string MODELS = "/api/admin/speech/models";

    private const string FILE_REFUSAL = "Each file needs a role, an https URL, a size and a SHA-256.";

    private static async Task<(HttpStatusCode Status, string? Error)> ErrorOf(HttpResponseMessage response)
        => (response.StatusCode, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());

    private static JsonElement ModelOf(JsonElement view, string id) => view.GetProperty("models").EnumerateArray().Single(m => m.GetProperty("id").GetString() == id);

    [Test]
    public async Task Activate_WhenSecondEnglishModel_ShouldDeactivateFirst()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("english-two", "en"))).EnsureSuccessStatusCode();

        using var activated = await ada.PutAsync($"{MODELS}/english-two/active", null);

        activated.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await activated.Content.ReadFromJsonAsync<JsonElement>();
        ModelOf(view, "english-two").GetProperty("active").GetBoolean().ShouldBeTrue();
        ModelOf(view, "parakeet-tdt-0.6b-v3-int8").GetProperty("active").GetBoolean().ShouldBeFalse();
        view.GetProperty("models").EnumerateArray()
            .Count(m => m.GetProperty("purpose").GetString() == "stt" && m.GetProperty("active").GetBoolean()
                && m.GetProperty("languages").EnumerateArray().Any(l => l.GetString() == "en")).ShouldBe(1);
    }

    [Test]
    public async Task Remove_WhenOnlyActiveForThai_ShouldRefuseWithMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("thai-one", "th"))).EnsureSuccessStatusCode();
        (await ada.PutAsync($"{MODELS}/thai-one/active", null)).EnsureSuccessStatusCode();

        using var removed = await ada.DeleteAsync($"{MODELS}/thai-one");

        (await ErrorOf(removed)).ShouldBe((HttpStatusCode.Conflict, "Make another model active for Thai first."));
    }

    [Test]
    public async Task Remove_WhenOnlyActiveVad_ShouldRefuseVoiceDetectorMessage()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var removed = await ada.DeleteAsync($"{MODELS}/silero-vad");

        (await ErrorOf(removed)).ShouldBe((HttpStatusCode.Conflict, "Make another voice detector active first."));
    }

    [Test]
    public async Task Remove_WhenInactive_ShouldSetRemovedAtAndDropItFromTheList()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("to-remove", "ko"))).EnsureSuccessStatusCode();

        using var removed = await ada.DeleteAsync($"{MODELS}/to-remove");

        removed.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await removed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("models").EnumerateArray()
            .Select(m => m.GetProperty("id").GetString()).ShouldNotContain("to-remove");
        using var scope = Factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.Single(m => m.Id == "to-remove").RemovedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Remove_WhenUnknown_ShouldAnswer404()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var removed = await ada.DeleteAsync($"{MODELS}/nothing-here");

        (await ErrorOf(removed)).ShouldBe((HttpStatusCode.NotFound, "That model isn't in the list."));
    }

    [Test]
    public async Task Activate_WhenUnknown_ShouldAnswer404()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var activated = await ada.PutAsync($"{MODELS}/nothing-here/active", null);

        (await ErrorOf(activated)).ShouldBe((HttpStatusCode.NotFound, "That model isn't in the list."));
    }

    [Test]
    public async Task AddModel_WhenFileUrlNotHttps_ShouldRefuse()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("plain-http", "es", url: "http://example.test/model.onnx"));

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
    }

    [Test]
    public async Task AddModel_WhenDuplicateId_ShouldAnswer409()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("twice", "de"))).EnsureSuccessStatusCode();

        using var again = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("twice", "de"));

        (await ErrorOf(again)).ShouldBe((HttpStatusCode.Conflict, "twice is already in the list."));
    }

    [Test]
    public async Task AddModel_WhenIdBlank_ShouldRefuse()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("  ", "fr"));

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, "Give the model an id."));
    }

    [Test]
    public async Task AddModel_WhenLanguageUnsupported_ShouldRefuse()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("klingon-one", "tlh"));

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, "tlh isn't a supported language."));
    }

    [Test]
    public async Task AddModel_WhenSttHasNoLanguage_ShouldRefuse()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = "no-language", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = Array.Empty<string>(), files = new[] { new { role = "encoder", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('b', 64) } } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, "A speech model needs at least one language."));
    }

    [Test]
    public async Task AddModel_WhenSha256NotLowerCaseHex_ShouldRefuse()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = "bad-sha", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "it" }, files = new[] { new { role = "encoder", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('A', 64) } } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
    }

    [Test]
    public async Task AddModel_WhenNotAdmin_ShouldAnswer403()
    {
        using var sam = ClientFor(TestUser.Sam);

        using var added = await sam.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("by-sam", "pt"));

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.Forbidden, "Admins only"));
    }

    [Test]
    public async Task AddModel_WhenValid_ShouldListItInactiveWithSummedBytes()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("dutch-one", "nl"));

        added.StatusCode.ShouldBe(HttpStatusCode.OK);
        var model = ModelOf(await added.Content.ReadFromJsonAsync<JsonElement>(), "dutch-one");
        (model.GetProperty("active").GetBoolean(), model.GetProperty("bytes").GetInt64()).ShouldBe((false, 1000L));
    }

    [Test]
    public async Task Latency_WhenDeliveriesRecorded_ShouldGroupByModelPair()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var now = Clock.GetUtcNow();
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var run = Guid.NewGuid();
            var recent = AddLine(db, deck, run, 1, "latency-stt", 200, now.AddDays(-1));
            var recent2 = AddLine(db, deck, run, 2, "latency-stt", 400, now.AddDays(-2));
            var old = AddLine(db, deck, run, 3, "latency-stt", 9000, now.AddDays(-31));
            AddDelivery(db, recent, "th", "model-a", TranslationOutcome.Translated, 300, 40);
            AddDelivery(db, recent2, "th", "model-a", TranslationOutcome.Translated, 500, 60);
            AddDelivery(db, recent2, "en", null, TranslationOutcome.Translated, 0, 20);
            AddDelivery(db, old, "th", "model-a", TranslationOutcome.Translated, 9000, 9000);
            AddDelivery(db, recent, "ja", "model-b", TranslationOutcome.TimedOut, 3000, 50);
            await db.SaveChangesAsync();
        }
        using var ada = ClientFor(TestUser.Ada);

        var view = await ada.GetFromJsonAsync<JsonElement>("/api/admin/speech");

        view.GetProperty("windowLabel").GetString().ShouldBe("Last 30 days");
        var rows = view.GetProperty("latency").EnumerateArray().Where(r => r.GetProperty("sttModelId").GetString() == "latency-stt").ToList();
        rows.Count.ShouldBe(3);
        var a = rows.Single(r => r.GetProperty("translateModelId").GetString() == "model-a");
        (a.GetProperty("lines").GetInt32(), a.GetProperty("sttP50Ms").GetInt32(), a.GetProperty("translateP50Ms").GetInt32(), a.GetProperty("translateP95Ms").GetInt32(), a.GetProperty("sendP50Ms").GetInt32(), a.GetProperty("notTranslatedPercent").GetInt32())
            .ShouldBe((2, 200, 300, 500, 40, 0));
        var b = rows.Single(r => r.GetProperty("translateModelId").GetString() == "model-b");
        (b.GetProperty("lines").GetInt32(), b.GetProperty("notTranslatedPercent").GetInt32()).ShouldBe((1, 100));
        var heard = rows.Single(r => r.GetProperty("translateModelId").ValueKind == JsonValueKind.Null);
        (heard.GetProperty("lines").GetInt32(), heard.GetProperty("translateP50Ms").ValueKind, heard.GetProperty("sendP50Ms").GetInt32())
            .ShouldBe((1, JsonValueKind.Null, 20));
    }

    [Test]
    public async Task AddModel_WhenAdded_ShouldLabelItWithTheDateOnly()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("label-one", "zh-Hans"));

        var model = ModelOf(await added.Content.ReadFromJsonAsync<JsonElement>(), "label-one");
        model.GetProperty("addedLabel").GetString().ShouldBe(DisplayDate.Day(Clock.GetUtcNow()));
    }

    [Test]
    public async Task AddModel_WhenIdOmitted_ShouldRefuseWithMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" }, files = new[] { new { role = "encoder", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('b', 64) } } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, "Give the model an id."));
    }

    [Test]
    public async Task AddModel_WhenIdNull_ShouldRefuseWithMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = (string?)null, purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" }, files = new[] { new { role = "encoder", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('b', 64) } } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, "Give the model an id."));
    }

    [Test]
    public async Task AddModel_WhenFilesOmitted_ShouldRefuseWithFileMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = "no-files", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
    }

    [Test]
    public async Task AddModel_WhenFilesNull_ShouldRefuseWithFileMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = "null-files", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" }, files = (object?)null };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
    }

    [Test]
    public async Task AddModel_WhenSttLanguagesOmittedOrNull_ShouldRefuseWithLanguageMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var file = new { role = "encoder", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('b', 64) };
        var omitted = new { id = "omitted-languages", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", files = new[] { file } };
        var nulled = new { id = "null-languages", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = (string[]?)null, files = new[] { file } };

        using var first = await ada.PostAsJsonAsync(MODELS, omitted);
        using var second = await ada.PostAsJsonAsync(MODELS, nulled);

        (await ErrorOf(first)).ShouldBe((HttpStatusCode.BadRequest, "A speech model needs at least one language."));
        (await ErrorOf(second)).ShouldBe((HttpStatusCode.BadRequest, "A speech model needs at least one language."));
    }

    [Test]
    public async Task AddModel_WhenFileRoleUnknown_ShouldRefuseWithFileMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var body = new { id = "odd-role", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" }, files = new[] { new { role = "weights", name = "e.onnx", url = "https://example.test/e.onnx", bytes = 1L, sha256 = new string('b', 64) } } };

        using var added = await ada.PostAsJsonAsync(MODELS, body);

        (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
    }

    [Test]
    public async Task AddModel_WhenIdWasRemoved_ShouldAnswer409()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("gone-then-back", "id"))).EnsureSuccessStatusCode();
        (await ada.DeleteAsync($"{MODELS}/gone-then-back")).EnsureSuccessStatusCode();

        using var again = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("gone-then-back", "id"));

        (await ErrorOf(again)).ShouldBe((HttpStatusCode.Conflict, "gone-then-back is already in the list."));
    }

    [Test]
    public async Task Activate_WhenIdWasRemoved_ShouldAnswer404()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("removed-then-active", "ms"))).EnsureSuccessStatusCode();
        (await ada.DeleteAsync($"{MODELS}/removed-then-active")).EnsureSuccessStatusCode();

        using var activated = await ada.PutAsync($"{MODELS}/removed-then-active/active", null);

        (await ErrorOf(activated)).ShouldBe((HttpStatusCode.NotFound, "That model isn't in the list."));
    }

    [Test]
    public async Task AddModel_WhenVad_ShouldListEmptyLanguages()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var added = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("vad-two", "en", purpose: "vad"));

        var model = ModelOf(await added.Content.ReadFromJsonAsync<JsonElement>(), "vad-two");
        model.GetProperty("languages").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task AddModel_WhenSameIdAddedTwice_ShouldAnswer200ThenConflict()
    {
        using var ada = ClientFor(TestUser.Ada);

        using var first = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("seq-twin", "vi"));
        using var second = await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("seq-twin", "vi"));

        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ErrorOf(second)).ShouldBe((HttpStatusCode.Conflict, "seq-twin is already in the list."));
    }

    [Test]
    public async Task Remove_WhenModelWasJustActivated_ShouldRefuseAndLeaveItTheOnlyActiveOne()
    {
        using var ada = ClientFor(TestUser.Ada);
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("seq-ko-a", "ko"))).EnsureSuccessStatusCode();
        (await ada.PutAsync($"{MODELS}/seq-ko-a/active", null)).EnsureSuccessStatusCode();
        (await ada.PostAsJsonAsync(MODELS, SpeechModelBodies.Model("seq-ko-b", "ko"))).EnsureSuccessStatusCode();

        using var activated = await ada.PutAsync($"{MODELS}/seq-ko-b/active", null);
        using var removed = await ada.DeleteAsync($"{MODELS}/seq-ko-b");

        activated.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await ErrorOf(removed)).ShouldBe((HttpStatusCode.Conflict, "Make another model active for Korean first."));
        var view = await ada.GetFromJsonAsync<JsonElement>("/api/admin/speech");
        (ModelOf(view, "seq-ko-b").GetProperty("active").GetBoolean(), ModelOf(view, "seq-ko-a").GetProperty("active").GetBoolean()).ShouldBe((true, false));
    }

    [Test]
    public async Task AddModel_WhenAFileFieldIsOmitted_ShouldRefuseWithFileMessage()
    {
        using var ada = ClientFor(TestUser.Ada);
        var url = "https://example.test/e.onnx";
        var sha = new string('b', 64);
        object[] files =
        [
            new { name = "e.onnx", url, bytes = 1L, sha256 = sha },
            new { role = "encoder", url, bytes = 1L, sha256 = sha },
            new { role = "encoder", name = "e.onnx", bytes = 1L, sha256 = sha },
            new { role = "encoder", name = "e.onnx", url, bytes = 1L },
            new { role = "encoder", name = "e.onnx", url, bytes = 1L, sha256 = (string?)null },
        ];

        foreach (var file in files)
        {
            var body = new { id = "partial-file", purpose = "stt", engine = "sherpa-onnx", modelType = "nemo_transducer", languages = new[] { "fr" }, files = new[] { file } };

            using var added = await ada.PostAsJsonAsync(MODELS, body);

            (await ErrorOf(added)).ShouldBe((HttpStatusCode.BadRequest, FILE_REFUSAL));
        }
    }

    [Test]
    public async Task Latency_WhenAtTheWindowEdge_ShouldCountTheEdgeAndNotTheMomentBefore()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var edge = Clock.GetUtcNow() - TimeSpan.FromDays(30);
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var run = Guid.NewGuid();
            var sends = new[] { 10, 20, 30, 40, 100 };
            for (var i = 0; i < sends.Length; i++)
            {
                var line = AddLine(db, deck, run, 10 + i, "edge-stt", 100, i == 0 ? edge : edge.AddDays(1));
                AddDelivery(db, line, "th", "edge-a", TranslationOutcome.Translated, 50, sends[i]);
            }
            var shared = AddLine(db, deck, run, 20, "edge-stt", 100, edge.AddDays(2));
            AddDelivery(db, shared, "ja", "edge-b", TranslationOutcome.Translated, 50, 5);
            AddDelivery(db, shared, "ko", "edge-b", TranslationOutcome.TimedOut, 50, 5);
            AddDelivery(db, shared, "zh", "edge-b", TranslationOutcome.Unreachable, 50, 5);
            var before = AddLine(db, deck, run, 30, "edge-stt", 100, edge.AddTicks(-1));
            AddDelivery(db, before, "th", "edge-c", TranslationOutcome.Translated, 50, 5);
            await db.SaveChangesAsync();
        }
        using var ada = ClientFor(TestUser.Ada);

        var view = await ada.GetFromJsonAsync<JsonElement>("/api/admin/speech");

        var rows = view.GetProperty("latency").EnumerateArray().Where(r => r.GetProperty("sttModelId").GetString() == "edge-stt").ToList();
        rows.Select(r => r.GetProperty("translateModelId").GetString()).Order().ShouldBe(["edge-a", "edge-b"]);
        var a = rows.Single(r => r.GetProperty("translateModelId").GetString() == "edge-a");
        (a.GetProperty("lines").GetInt32(), a.GetProperty("sendP50Ms").GetInt32(), a.GetProperty("sendP95Ms").GetInt32()).ShouldBe((5, 30, 100));
        rows.Single(r => r.GetProperty("translateModelId").GetString() == "edge-b").GetProperty("notTranslatedPercent").GetInt32().ShouldBe(67);
    }

    [Test]
    public async Task Cleanup_WhenLinesCleaned_ShouldCountEachLineOncePerModelWithoutDeliveries()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var now = Clock.GetUtcNow();
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var run = Guid.NewGuid();
            var seq = 100;
            foreach (var (outcome, ms) in new[] { (CleanupOutcome.Cleaned, 100), (CleanupOutcome.Cleaned, 200), (CleanupOutcome.Unchanged, 300), (CleanupOutcome.Empty, 400), (CleanupOutcome.TimedOut, 800), (CleanupOutcome.Failed, 50), (CleanupOutcome.Off, 5), (CleanupOutcome.Cleaned, 999) })
            {
                var old = ms == 999;
                AddCleanedLine(db, deck, run, seq++, "clean-a", outcome, ms, old ? now.AddDays(-31) : now.AddDays(-1));
            }
            AddCleanedLine(db, deck, run, seq++, "clean-b", CleanupOutcome.Cleaned, 70, now.AddDays(-1));
            AddCleanedLine(db, deck, run, seq++, "clean-c", CleanupOutcome.Off, 0, now.AddDays(-1));
            AddCleanedLine(db, deck, run, seq++, null, null, 0, now.AddDays(-1));
            AddCleanedLine(db, deck, run, seq, null, CleanupOutcome.Failed, 9, now.AddDays(-1));
            await db.SaveChangesAsync();
        }
        using var ada = ClientFor(TestUser.Ada);

        var view = await ada.GetFromJsonAsync<JsonElement>("/api/admin/speech");

        var rows = view.GetProperty("cleanup").EnumerateArray().Where(r => r.GetProperty("modelId").GetString()!.StartsWith("clean-")).ToList();
        rows.Select(r => r.GetProperty("modelId").GetString()).ShouldBe(["clean-a", "clean-b"]);
        var a = rows[0];
        (a.GetProperty("lines").GetInt32(), a.GetProperty("p50Ms").GetInt32(), a.GetProperty("p95Ms").GetInt32(), a.GetProperty("cleanedPercent").GetInt32(), a.GetProperty("droppedPercent").GetInt32(), a.GetProperty("fallbackPercent").GetInt32())
            .ShouldBe((6, 200, 800, 33, 17, 33));
        var b = rows[1];
        (b.GetProperty("lines").GetInt32(), b.GetProperty("p50Ms").GetInt32(), b.GetProperty("cleanedPercent").GetInt32(), b.GetProperty("fallbackPercent").GetInt32())
            .ShouldBe((1, 70, 100, 0));
    }

    private static void AddCleanedLine(AppDbContext db, string deck, Guid run, int seq, string? model, CleanupOutcome? outcome, int ms, DateTimeOffset receivedAt)
        => db.CaptionLines.Add(new CaptionLineRow { Id = Guid.NewGuid(), DeckId = deck, RunId = run, Seq = seq, Lang = "en", Slide = 1, ReceivedAt = receivedAt, HeardAtMs = 0, SttMs = 1, SttModelId = "cleanup-stt", Confidence = 0.9, CleanupOutcome = outcome, CleanupModelId = model, CleanupMs = ms });

    private static Guid AddLine(AppDbContext db, string deck, Guid run, int seq, string sttModel, int sttMs, DateTimeOffset receivedAt)
    {
        var line = new CaptionLineRow { Id = Guid.NewGuid(), DeckId = deck, RunId = run, Seq = seq, Lang = "en", Slide = 1, ReceivedAt = receivedAt, HeardAtMs = 0, SttMs = sttMs, SttModelId = sttModel, Confidence = 0.9 };
        db.CaptionLines.Add(line);
        return line.Id;
    }

    private static void AddDelivery(AppDbContext db, Guid line, string lang, string? translateModel, TranslationOutcome outcome, int translateMs, int sendMs)
        => db.CaptionDeliveries.Add(new CaptionDeliveryRow { Id = Guid.NewGuid(), LineId = line, Lang = lang, Outcome = outcome, TranslateModelId = translateModel, TranslateMs = translateMs, SendMs = sendMs });
}
