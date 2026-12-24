using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPlaybookVisibility for route tests: answers the notice of playbooks.json and records its dismissal. No route calls SetAsync.
public sealed class FakePlaybookVisibility : IPlaybookVisibility
{
    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePlaybookVisibility>().AddSingleton<IPlaybookVisibility>(provider => provider.GetRequiredService<FakePlaybookVisibility>());

    public IReadOnlyList<string> Calls()
    {
        lock (_gate)
        {
            return [.. _calls];
        }
    }

    public Task<PlaybookVisibilityView> SetAsync(ICurrentActor actor, string id, Visibility visibility, bool makePagesPublic)
        => throw new NotSupportedException("No route changes a playbook's visibility through this service.");

    public Task<PlaybookNoticeView?> NoticeAsync(ICurrentActor actor)
        => Task.FromResult(PlaybookScreenShapes.Sample<PlaybooksView>(PlaybookScreenShapes.LIST_FILE).Notice);

    public Task DismissNoticeAsync(ICurrentActor actor)
    {
        Record("DismissNotice");
        return Task.CompletedTask;
    }

    private void Record(string call)
    {
        lock (_gate)
        {
            _calls.Add(call);
        }
    }
}
