using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// TODO: replaced by the real list over the SpeechModels table; until then the manifest answers the speech-models.json
// sample and every admin read and write answers the admin-speech.json sample.
[RegisterPerRequest(For = typeof(ISpeechModels))]
public class SpeechModelsStub : ISpeechModels
{
    public Task<SpeechModelsView> ManifestAsync(CancellationToken cancellationToken)
        => Task.FromResult(LiveSpeechSamples.Read<SpeechModelsView>(LiveSpeechSamples.SPEECH_MODELS));

    public Task<AdminSpeechView> AdminViewAsync(CancellationToken cancellationToken) => Task.FromResult(Sample());

    public Task<AdminSpeechView> AddAsync(AdminSpeechModelInput input, CancellationToken cancellationToken) => Task.FromResult(Sample());

    public Task<AdminSpeechView> ActivateAsync(string id, CancellationToken cancellationToken) => Task.FromResult(Sample());

    public Task<AdminSpeechView> RemoveAsync(string id, CancellationToken cancellationToken) => Task.FromResult(Sample());

    private static AdminSpeechView Sample() => LiveSpeechSamples.Read<AdminSpeechView>(LiveSpeechSamples.ADMIN_SPEECH);
}
