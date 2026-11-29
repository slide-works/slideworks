namespace SlideWorks.WebApi.Tests.LiveSpeech;

// Request bodies for POST /api/admin/speech/models.
public static class SpeechModelBodies
{
    public static object Model(string id, string language, string purpose = "stt", string url = "https://example.test/model.onnx")
        => new
        {
            id,
            purpose,
            engine = "sherpa-onnx",
            modelType = "nemo_transducer",
            languages = purpose == "vad" ? Array.Empty<string>() : [language],
            files = new[] { new { role = "encoder", name = "encoder.onnx", url, bytes = 1000L, sha256 = new string('a', 64) } },
            licence = "MIT",
        };
}
