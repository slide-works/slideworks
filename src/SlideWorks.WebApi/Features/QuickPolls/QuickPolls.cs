using Agoda.IoC.Core;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// TODO: a stand-in that answers one sample view and writes nothing. The real actions on the quick poll's rows replace it.
[RegisterPerRequest(For = typeof(IQuickPolls))]
public class QuickPolls : IQuickPolls
{
    public Task<QuickPollView> StartAsync(string deckId, StartQuickPoll start) => SampleAsync();

    public Task<QuickPollView> CloseAsync(string deckId, Guid quickId) => SampleAsync();

    public Task<QuickPollView> RevealAsync(string deckId, Guid quickId) => SampleAsync();

    public Task<QuickPollView> NewRoundAsync(string deckId, Guid quickId) => SampleAsync();

    public Task<QuickPollView> BackAsync(string deckId, Guid quickId) => SampleAsync();

    public Task<QuickPollView> SizeAsync(string deckId, Guid quickId, QuickPollSize size) => SampleAsync();

    private static Task<QuickPollView> SampleAsync() => Task.FromResult(new QuickPollView(new PollControlView(
        201, 8, "8d0b5e71-2a3c-4f96-b7d4-19c6a0f4e001", 1, PollPhase.Open,
        PollSettings.Default with { Opens = PollOpens.Manual },
        "Who has tried this?", ["Yes", "No"], 38, 41, [26, 12], true, false, false, [],
        Quick: new QuickControl("3f6a1c2e-9b47-4d58-a1f0-7c2e5b90d001", QuickPreset.YesNo, false, false, false, QuickSaved.None))));
}
