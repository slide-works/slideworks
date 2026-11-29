namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// The speech model list (L4, L5): the manifest the app downloads from, and the admin's edits of it. Every admin write
// answers the refreshed admin view.
public interface ISpeechModels
{
    Task<SpeechModelsView> ManifestAsync(CancellationToken cancellationToken);

    Task<AdminSpeechView> AdminViewAsync(CancellationToken cancellationToken);

    Task<AdminSpeechView> AddAsync(AdminSpeechModelInput input, CancellationToken cancellationToken);

    Task<AdminSpeechView> ActivateAsync(string id, CancellationToken cancellationToken);

    Task<AdminSpeechView> RemoveAsync(string id, CancellationToken cancellationToken);
}
