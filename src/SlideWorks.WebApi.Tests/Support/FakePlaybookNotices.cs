using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// IPlaybookNotices for route tests: answers the notice of playbooks.json and records its dismissal.
public sealed class FakePlaybookNotices : IPlaybookNotices
{
    private readonly Lock _gate = new();
    private readonly List<string> _calls = [];

    public static void Register(IServiceCollection services)
        => services.AddSingleton<FakePlaybookNotices>().AddSingleton<IPlaybookNotices>(provider => provider.GetRequiredService<FakePlaybookNotices>());

    public IReadOnlyList<string> Calls()
    {
        lock (_gate)
        {
            return [.. _calls];
        }
    }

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
