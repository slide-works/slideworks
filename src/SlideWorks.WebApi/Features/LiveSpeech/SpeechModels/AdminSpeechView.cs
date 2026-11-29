namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// GET /api/admin/speech, and the answer to every write (src/contracts/screens/admin-speech.json, L5). WindowLabel is
// "Last 30 days".
public sealed record AdminSpeechView(
    IReadOnlyList<AdminSpeechModel> Models,
    IReadOnlyList<AdminSpeechLatencyRow> Latency,
    IReadOnlyList<AdminCleanupRow> Cleanup,
    string WindowLabel);
